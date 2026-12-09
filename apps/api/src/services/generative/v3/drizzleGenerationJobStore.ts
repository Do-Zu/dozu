import { eq, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { generationJobsTable } from '@/models/generationJob.model';
import type { TYPE_PROMPT } from '@/utils/prompt';
import type { GenerationJobRecord, GenerationJobState, GenerationJobStore } from './generationJobStore';

/** Any Drizzle Postgres handle: PGlite (Desktop App) or node-postgres (Website). */
type AnyPgDb = PgDatabase<PgQueryResultHKT, any>;

/** Keeps generation jobs in the app database. One statement per call: nothing here holds a transaction open. */
export class DrizzleGenerationJobStore implements GenerationJobStore {
    constructor(private readonly db: AnyPgDb) {}

    /**
     * Creates the table if it is missing. The Desktop App gets it from migration 0001; the Website's migrations are
     * managed by developers outside this repository, so its startup makes sure the table is there.
     */
    static async ensureTable(db: AnyPgDb): Promise<void> {
        await db.execute(sql`
            CREATE TABLE IF NOT EXISTS "generation_jobs" (
                "job_id" uuid PRIMARY KEY NOT NULL,
                "type" varchar(50) NOT NULL,
                "state" varchar(20) DEFAULT 'queued' NOT NULL,
                "result" jsonb,
                "error" text,
                "attempts" integer DEFAULT 0 NOT NULL,
                "created_at" timestamp with time zone DEFAULT now() NOT NULL,
                "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
                CONSTRAINT "generation_jobs_state_valid" CHECK ("generation_jobs"."state" IN ('queued', 'running', 'succeeded', 'failed'))
            )`);
    }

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
