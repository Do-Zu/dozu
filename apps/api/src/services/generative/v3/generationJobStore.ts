import type { TYPE_PROMPT } from '@/utils/prompt';

export type GenerationJobState = 'queued' | 'running' | 'succeeded' | 'failed';

export interface GenerationJobRecord {
    jobId: string;
    type: TYPE_PROMPT;
    state: GenerationJobState;
    /** What the LLM produced; set when the job succeeded. */
    result?: unknown;
    /** Why the job failed; set when it failed (including "interrupted by a restart"). */
    error?: string;
    /** How many times a worker has started this job. */
    attempts: number;
}

/**
 * Where a generation job's status and result are kept for the web client (poll route, SSE catch-up).
 * Every method is a single short statement: no transaction is ever open while the LLM runs (ADR 0008).
 */
export interface GenerationJobStore {
    create(jobId: string, type: TYPE_PROMPT): Promise<void>;
    markRunning(jobId: string, attempt: number): Promise<void>;
    markSucceeded(jobId: string, result: unknown): Promise<void>;
    markFailed(jobId: string, error: string): Promise<void>;
    get(jobId: string): Promise<GenerationJobRecord | undefined>;
}

/** Keeps records in this process. The Website's development build uses it; so do tests. */
export class InMemoryGenerationJobStore implements GenerationJobStore {
    private readonly records = new Map<string, GenerationJobRecord>();

    async create(jobId: string, type: TYPE_PROMPT): Promise<void> {
        this.records.set(jobId, { jobId, type, state: 'queued', attempts: 0 });
    }

    async markRunning(jobId: string, attempt: number): Promise<void> {
        this.update(jobId, { state: 'running', attempts: attempt });
    }

    async markSucceeded(jobId: string, result: unknown): Promise<void> {
        this.update(jobId, { state: 'succeeded', result, error: undefined });
    }

    async markFailed(jobId: string, error: string): Promise<void> {
        this.update(jobId, { state: 'failed', error });
    }

    async get(jobId: string): Promise<GenerationJobRecord | undefined> {
        const record = this.records.get(jobId);
        return record && { ...record };
    }

    private update(jobId: string, patch: Partial<GenerationJobRecord>): void {
        const record = this.records.get(jobId);
        if (record) Object.assign(record, patch);
    }
}
