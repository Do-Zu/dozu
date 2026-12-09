import { randomUUID } from 'crypto';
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

interface Job {
    id: JobId;
    kind: string;
    payload: unknown;
    retries: number;
    backoffMs: number;
    state: JobStatus['state'];
    attempts: number;
    result?: unknown;
    error?: string;
    /** Earliest time the job may run again (retry backoff). */
    notBefore: number;
}

interface Worker {
    handler: JobHandler;
    concurrency: number;
    running: number;
}

/** In-process JobQueue. Jobs and results are lost on restart, which is fine for tests and the first Local Service build. */
export class InMemoryJobQueue implements JobQueue {
    private readonly jobs = new Map<JobId, Job>();
    private readonly workers = new Map<string, Worker>();
    private readonly listeners = new Map<string, Set<(id: JobId, outcome: Settled) => void>>();
    private readonly finished: JobId[] = [];
    private readonly inFlight = new Set<Promise<void>>();
    private readonly timers = new Set<ReturnType<typeof setTimeout>>();
    private stopped = false;

    constructor(private readonly options: { keepFinished?: number } = {}) {}

    async enqueue(kind: string, payload: unknown, opts: EnqueueOptions = {}): Promise<JobId> {
        if (this.stopped) throw new Error('JobQueue is stopped');

        const id = opts.id ?? randomUUID();
        this.jobs.set(id, {
            id,
            kind,
            payload,
            retries: Math.max(1, opts.retries ?? 1),
            backoffMs: opts.backoffMs ?? 1000,
            state: 'queued',
            attempts: 0,
            notBefore: 0,
        });

        this.pump(kind);
        return id;
    }

    async status(id: JobId): Promise<JobStatus | undefined> {
        const job = this.jobs.get(id);
        if (!job) return undefined;

        const { state, result, error, attempts } = job;
        return { state, result, error, attempts };
    }

    work(kind: string, handler: JobHandler, opts: WorkOptions = {}): void {
        this.workers.set(kind, { handler, concurrency: Math.max(1, opts.concurrency ?? 1), running: 0 });
        this.pump(kind);
    }

    onSettled(kind: string, listener: (id: JobId, outcome: Settled) => void): Unsubscribe {
        const set = this.listeners.get(kind) ?? new Set();
        set.add(listener);
        this.listeners.set(kind, set);
        return () => set.delete(listener);
    }

    async stop(): Promise<void> {
        this.stopped = true;
        this.timers.forEach(clearTimeout);
        this.timers.clear();
        await Promise.allSettled([...this.inFlight]);
    }

    private pump(kind: string): void {
        const worker = this.workers.get(kind);
        if (!worker || this.stopped) return;

        const now = Date.now();
        for (const job of this.jobs.values()) {
            if (worker.running >= worker.concurrency) return;
            if (job.kind !== kind || job.state !== 'queued' || job.notBefore > now) continue;

            this.run(job, worker);
        }
    }

    private run(job: Job, worker: Worker): void {
        job.state = 'running';
        job.attempts += 1;
        worker.running += 1;

        const task = (async () => {
            try {
                const result = await worker.handler(job.payload, { jobId: job.id, attempt: job.attempts });
                job.state = 'succeeded';
                job.result = result;
                job.error = undefined;
                this.settle(job, { state: 'succeeded', result });
            } catch (err) {
                const message = err instanceof Error ? err.message : String(err);
                if (job.attempts < job.retries && !this.stopped) {
                    this.scheduleRetry(job, message);
                } else {
                    job.state = 'failed';
                    job.error = message;
                    this.settle(job, { state: 'failed', error: message });
                }
            } finally {
                worker.running -= 1;
                this.pump(job.kind);
            }
        })();

        this.inFlight.add(task);
        void task.finally(() => this.inFlight.delete(task));
    }

    private scheduleRetry(job: Job, message: string): void {
        const delay = job.backoffMs * 2 ** (job.attempts - 1);
        job.state = 'queued';
        job.error = message;
        job.notBefore = Date.now() + delay;

        const timer = setTimeout(() => {
            this.timers.delete(timer);
            // The backoff has elapsed. Timers can fire slightly before Date.now() reaches notBefore, and pump()
            // would then skip the job with no timer left to wake it, leaving it queued forever.
            job.notBefore = 0;
            this.pump(job.kind);
        }, delay);
        this.timers.add(timer);
    }

    private settle(job: Job, outcome: Settled): void {
        for (const listener of this.listeners.get(job.kind) ?? []) {
            try {
                listener(job.id, outcome);
            } catch {
                // A faulty listener must not break the queue.
            }
        }

        this.finished.push(job.id);
        const keep = this.options.keepFinished ?? 100;
        while (this.finished.length > keep) {
            this.jobs.delete(this.finished.shift()!);
        }
    }
}
