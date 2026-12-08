/* eslint-disable no-unused-vars */
/**
 * JobQueue - durable-work seam (ADR 0002, planning/desktop/architecture-options.md §2).
 *
 * Callers never see the backend. Today the only adapter is `InMemoryJobQueue`
 * (jobs vanish on restart). Issue #71 adds a pg-boss adapter on the app database
 * behind this same interface; nothing outside `libs/queue` should change then.
 */
export type JobId = string;

export type JobState = 'queued' | 'running' | 'succeeded' | 'failed';

export interface JobStatus {
    state: JobState;
    result?: unknown;
    error?: string;
    attempts: number;
}

export type Settled = { state: 'succeeded'; result: unknown } | { state: 'failed'; error: string };

export interface EnqueueOptions {
    /** Use this id instead of a generated one. */
    id?: JobId;
    /** Total attempts including the first. Default 1. */
    retries?: number;
    /** Delay before the first retry; doubles on each further retry. Default 1000. */
    backoffMs?: number;
}

export interface WorkOptions {
    concurrency?: number;
}

export type JobHandler<P = any> = (payload: P, ctx: { jobId: JobId; attempt: number }) => Promise<unknown>;

export type Unsubscribe = () => void;

export interface JobQueue {
    enqueue(kind: string, payload: unknown, opts?: EnqueueOptions): Promise<JobId>;
    status(id: JobId): Promise<JobStatus | undefined>;
    work(kind: string, handler: JobHandler, opts?: WorkOptions): void;
    onSettled(kind: string, listener: (id: JobId, outcome: Settled) => void): Unsubscribe;
    /** Drain running jobs and refuse new ones. */
    stop(): Promise<void>;
}
