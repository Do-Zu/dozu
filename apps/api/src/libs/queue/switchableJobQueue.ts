import type { EnqueueOptions, JobHandler, JobId, JobQueue, JobStatus, Settled, Unsubscribe, WorkOptions } from './jobQueue';

type Listener = (id: JobId, outcome: Settled) => void;

/**
 * The JobQueue the services hold. Services register their workers when their modules load, before the database is
 * open; the real backend (pg-boss on the database) can only exist after that. This forwards to whichever backend is
 * attached and replays the registrations onto it. Until one is attached, enqueue and status fail loudly instead of
 * quietly keeping jobs somewhere that vanishes on restart.
 */
export class SwitchableJobQueue implements JobQueue {
    private backend?: JobQueue;
    private readonly workers: { kind: string; handler: JobHandler; opts?: WorkOptions }[] = [];
    private readonly listeners: { kind: string; listener: Listener; active: boolean }[] = [];

    /**
     * Makes `next` the backend: registers every worker and listener on it. Do it before serving requests. A backend that
     * was attached earlier is stopped first (the Website's in-memory default gives way to the desktop one).
     */
    async attach(next: JobQueue): Promise<void> {
        const previous = this.backend;
        this.backend = undefined;
        await previous?.stop();
        this.backend = next;
        for (const { kind, listener, active } of this.listeners) {
            if (active) next.onSettled(kind, listener);
        }
        for (const { kind, handler, opts } of this.workers) next.work(kind, handler, opts);
    }

    enqueue(kind: string, payload: unknown, opts?: EnqueueOptions): Promise<JobId> {
        return this.ready().enqueue(kind, payload, opts);
    }

    status(id: JobId): Promise<JobStatus | undefined> {
        return this.ready().status(id);
    }

    work(kind: string, handler: JobHandler, opts?: WorkOptions): void {
        this.workers.push({ kind, handler, opts });
        this.backend?.work(kind, handler, opts);
    }

    onSettled(kind: string, listener: Listener): Unsubscribe {
        const entry = { kind, listener, active: true };
        this.listeners.push(entry);
        const unsubscribe = this.backend?.onSettled(kind, listener);
        return () => {
            entry.active = false;
            unsubscribe?.();
        };
    }

    async stop(): Promise<void> {
        await this.backend?.stop();
    }

    private ready(): JobQueue {
        if (!this.backend) return rejecting;
        return this.backend;
    }
}

const notReady = () => Promise.reject(new Error('The job queue is not ready: the database is still opening'));
const rejecting: JobQueue = {
    enqueue: notReady,
    status: notReady,
    work: () => undefined,
    onSettled: () => () => undefined,
    stop: async () => undefined,
};
