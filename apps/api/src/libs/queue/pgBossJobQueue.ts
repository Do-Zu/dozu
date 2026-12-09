import type { PGlite } from '@electric-sql/pglite';
import type { PgBoss } from 'pg-boss';
import { loadPgBoss } from './pgBossLoader';
import type {
    EnqueueOptions,
    JobHandler,
    JobId,
    JobQueue,
    JobStatus,
    Settled,
    Unsubscribe,
    WorkOptions,
} from './jobQueue';

type Listener = (id: JobId, outcome: Settled) => void;

/** What a job row carries: the caller's payload and how many attempts it may have (pg-boss only counts retries). */
interface Envelope {
    payload: unknown;
    retries: number;
}

/** A Postgres server the queue connects to itself (the Website). The Desktop App passes its PGlite handle instead. */
export interface PostgresConnection {
    connectionString: string;
    /** Connections pg-boss may open. Default 10. */
    max?: number;
    ssl?: boolean | { rejectUnauthorized: boolean };
}

const isPostgresConnection = (source: PGlite | PostgresConnection): source is PostgresConnection =>
    'connectionString' in source;

export interface PgBossJobQueueOptions {
    /** How often an idle worker looks for work, in seconds (pg-boss minimum 0.5). Default 1. */
    pollingIntervalSeconds?: number;
    /** Longest a job may run before pg-boss treats it as lost, in seconds. Default 30 minutes. */
    expireInSeconds?: number;
    log?: (line: string) => void;
}

/** Why a job that was running when the Local Service stopped did not finish. */
export const INTERRUPTED_BY_RESTART = 'The Local Service stopped while this job was running';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * JobQueue on the app database through pg-boss (ADR 0002, ADR 0008). Jobs, their retries and their results are
 * rows in the `pgboss` schema of that database, so they survive a restart. The Desktop App hands in its PGlite handle;
 * the Website (a real Postgres) hands in a connection string, and the queue then owns its own pool.
 *
 * - The Local Service is the only process that has the database open, so a job still "running" at startup was cut off
 *   by the previous process. `recoverInterrupted` resumes it (while attempts remain) or fails it with
 *   INTERRUPTED_BY_RESTART, and tells the settled listeners about the failure.
 * - The handler's result is returned to pg-boss, which stores it as the job output. No transaction is held while a
 *   handler runs: pg-boss claims and completes jobs with separate statements.
 * - Job ids must be UUIDs (pg-boss's job id type).
 * - It does not own a PGlite instance it was given: stop() never closes it. A pool made from a connection string is closed.
 */
export class PgBossJobQueue implements JobQueue {
    private boss?: PgBoss;
    private starting?: Promise<PgBoss>;
    private stopped = false;
    private readonly known = new Set<string>();
    private readonly listeners = new Map<string, Set<Listener>>();
    private readonly workers = new Map<string, Promise<void>>();

    constructor(
        private readonly source: PGlite | PostgresConnection,
        private readonly options: PgBossJobQueueOptions = {}
    ) {}

    async enqueue(kind: string, payload: unknown, opts: EnqueueOptions = {}): Promise<JobId> {
        if (this.stopped) throw new Error('JobQueue is stopped');
        if (opts.id !== undefined && !UUID.test(opts.id)) throw new Error('A pg-boss job id must be a UUID');

        const boss = await this.start();
        await this.ensureQueue(boss, kind);

        const retries = Math.max(1, opts.retries ?? 1);
        const envelope: Envelope = { payload, retries };
        const id = await boss.send(kind, envelope as unknown as object, {
            ...(opts.id ? { id: opts.id } : {}),
            retryLimit: retries - 1,
            retryDelay: Math.max(1, Math.ceil((opts.backoffMs ?? 1000) / 1000)),
            retryBackoff: true,
            expireInSeconds: this.options.expireInSeconds ?? 30 * 60,
        });
        if (!id) throw new Error(`Job was not accepted by the queue ${kind}`);
        return id;
    }

    async status(id: JobId): Promise<JobStatus | undefined> {
        if (!UUID.test(id)) return undefined;
        await this.start();
        const { rows } = await this.query<{ state: string; retry_count: number; output: any }>(
            `select state, retry_count, output from pgboss.job where id = $1`,
            [id]
        );
        const row = rows[0];
        if (!row) return undefined;

        const attempts = row.state === 'created' ? 0 : row.retry_count + (row.state === 'retry' ? 0 : 1);
        switch (row.state) {
            case 'completed':
                return { state: 'succeeded', result: row.output?.result, attempts };
            case 'failed':
            case 'cancelled':
                return { state: 'failed', error: row.output?.message ?? 'Job failed', attempts };
            case 'active':
                return { state: 'running', attempts };
            default:
                return { state: 'queued', attempts };
        }
    }

    work(kind: string, handler: JobHandler, opts: WorkOptions = {}): void {
        if (this.workers.has(kind)) throw new Error(`Queue ${kind} already has a worker`);
        const registered = this.start().then(async boss => {
            await this.ensureQueue(boss, kind);
            await this.recoverInterrupted(boss, kind);
            await boss.work(
                kind,
                {
                    pollingIntervalSeconds: this.options.pollingIntervalSeconds ?? 1,
                    batchSize: 1,
                    localConcurrency: Math.max(1, opts.concurrency ?? 1),
                },
                async ([job]) => {
                    const { payload, retries } = job.data as unknown as Envelope;
                    const attempt = job.retryCount + 1;
                    try {
                        const result = await handler(payload, { jobId: job.id, attempt });
                        this.emitOnceRecorded(kind, job.id, { state: 'succeeded', result });
                        return { result } as never;
                    } catch (error) {
                        if (attempt >= retries) this.emitOnceRecorded(kind, job.id, { state: 'failed', error: errorMessage(error) });
                        throw error;
                    }
                }
            );
        });
        this.workers.set(kind, registered);
        registered.catch(error => this.options.log?.(`queue ${kind} could not start its worker: ${errorMessage(error)}`));
    }

    onSettled(kind: string, listener: Listener): Unsubscribe {
        const set = this.listeners.get(kind) ?? new Set<Listener>();
        set.add(listener);
        this.listeners.set(kind, set);
        return () => set.delete(listener);
    }

    async stop(): Promise<void> {
        this.stopped = true;
        if (!this.starting) return;
        const boss = await this.starting.catch(() => undefined);
        await boss?.stop({ graceful: true, close: isPostgresConnection(this.source), timeout: 30_000 });
    }

    /** Resolves when the queue is running and every registered worker is polling. For tests and startup. */
    async ready(): Promise<void> {
        await this.start();
        await Promise.all(this.workers.values());
    }

    private start(): Promise<PgBoss> {
        this.starting ??= (async () => {
            const { PgBoss, fromPglite } = await loadPgBoss();
            const boss = isPostgresConnection(this.source)
                ? new PgBoss({
                      connectionString: this.source.connectionString,
                      max: this.source.max ?? 10,
                      ...(this.source.ssl !== undefined ? { ssl: this.source.ssl } : {}),
                  })
                : new PgBoss({ db: fromPglite(this.source), backend: 'pglite' });
            boss.on('error', error => this.options.log?.(`pg-boss: ${errorMessage(error)}`));
            await boss.start();
            this.boss = boss;
            return boss;
        })();
        return this.starting;
    }

    private async query<T>(text: string, values: unknown[]): Promise<{ rows: T[] }> {
        const boss = await this.start();
        return boss.getDb().executeSql(text, values);
    }

    private async ensureQueue(boss: PgBoss, kind: string): Promise<void> {
        if (this.known.has(kind)) return;
        await boss.createQueue(kind);
        this.known.add(kind);
    }

    /** See the class comment: whatever the previous process left running is resumed or failed with a reason. */
    private async recoverInterrupted(boss: PgBoss, kind: string): Promise<void> {
        const { rows } = await this.query<{ id: string }>(
            `select id from pgboss.job where name = $1 and state = 'active'`,
            [kind]
        );
        for (const { id } of rows) {
            await boss.fail(kind, id, { message: INTERRUPTED_BY_RESTART });
            const job = await boss.getJobById(kind, id);
            this.options.log?.(`job ${id} was running when the Local Service stopped; now ${job?.state}`);
            if (job?.state === 'failed') this.emit(kind, id, { state: 'failed', error: INTERRUPTED_BY_RESTART });
        }
    }

    /**
     * pg-boss records the outcome after the handler returns, so tell listeners only once status() agrees with what
     * they are about to hear. Gives up waiting after 10 seconds and tells them anyway.
     */
    private emitOnceRecorded(kind: string, id: JobId, outcome: Settled): void {
        void (async () => {
            const deadline = Date.now() + 10_000;
            while (Date.now() < deadline) {
                const status = await this.status(id).catch(() => undefined);
                if (status && status.state === outcome.state) break;
                await new Promise(resolve => setTimeout(resolve, 25));
            }
            this.emit(kind, id, outcome);
        })();
    }

    private emit(kind: string, id: JobId, outcome: Settled): void {
        for (const listener of this.listeners.get(kind) ?? []) {
            try {
                listener(id, outcome);
            } catch (error) {
                this.options.log?.(`settled listener threw: ${errorMessage(error)}`);
            }
        }
    }
}
