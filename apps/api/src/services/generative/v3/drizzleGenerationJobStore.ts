import { eq } from 'drizzle-orm';
import type { DesktopDb } from '@/desktop/db/desktopDatabase';
import { generationJobsTable } from '@/desktop/db/schema';
import type { TYPE_PROMPT } from '@/utils/prompt';
import type { GenerationJobRecord, GenerationJobState, GenerationJobStore } from './generationJobStore';

/** Keeps generation jobs in the desktop database. One statement per call: nothing here holds a transaction open. */
export class DrizzleGenerationJobStore implements GenerationJobStore {
    constructor(private readonly db: DesktopDb) {}

    async create(jobId: string, type: TYPE_PROMPT): Promise<void> {
        await this.db.insert(generationJobsTable).values({ jobId, type });
    }

    async markRunning(jobId: string, attempt: number): Promise<void> {
        await this.update(jobId, { state: 'running', attempts: attempt });
    }

    async markSucceeded(jobId: string, result: unknown): Promise<void> {
        await this.update(jobId, { state: 'succeeded', result: result ?? null, error: null });
    }

    async markFailed(jobId: string, error: string): Promise<void> {
        await this.update(jobId, { state: 'failed', error });
    }

    async get(jobId: string): Promise<GenerationJobRecord | undefined> {
        const [row] = await this.db.select().from(generationJobsTable).where(eq(generationJobsTable.jobId, jobId));
        if (!row) return undefined;

        return {
            jobId: row.jobId,
            type: row.type as TYPE_PROMPT,
            state: row.state as GenerationJobState,
            attempts: row.attempts,
            ...(row.result !== null ? { result: row.result } : {}),
            ...(row.error !== null ? { error: row.error } : {}),
        };
    }

    private async update(jobId: string, patch: Partial<typeof generationJobsTable.$inferInsert>): Promise<void> {
        await this.db
            .update(generationJobsTable)
            .set({ ...patch, updatedAt: new Date() })
            .where(eq(generationJobsTable.jobId, jobId));
    }
}
