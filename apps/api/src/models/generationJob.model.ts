import { sql } from 'drizzle-orm';
import { check, integer, jsonb, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

/**
 * A content generation job as the web client sees it (the Website and the Desktop App both use this table): its state and, when it finished, its result or the reason it
 * failed. The queue itself (retries, which worker holds the job) lives in pg-boss's own `pgboss` schema; this table is
 * what the status route and SSE read, and it is what survives a Local Service restart.
 */
export const generationJobsTable = pgTable(
    'generation_jobs',
    {
        jobId: uuid('job_id').primaryKey(),
        type: varchar('type', { length: 50 }).notNull(),
        state: varchar('state', { length: 20 }).notNull().default('queued'),
        result: jsonb('result'),
        error: text('error'),
        attempts: integer('attempts').notNull().default(0),
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    },
    table => ({
        stateValid: check('generation_jobs_state_valid', sql`${table.state} IN ('queued', 'running', 'succeeded', 'failed')`),
    })
);
