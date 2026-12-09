import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { jobQueue, PgBossJobQueue, type JobQueue } from '@/libs/queue';
import type { PostgresConnection } from '@/libs/queue/pgBossJobQueue';
import { DrizzleGenerationJobStore } from './drizzleGenerationJobStore';
import { attachGenerationJobStore } from './generationJobStore.provider';
import type { GenerationJobStore } from './generationJobStore';

/**
 * Website startup step: generation jobs and their status rows go to the Website's own Postgres, the same way the Desktop
 * App keeps them in its PGlite database. Creates the job table if needed, attaches the store, then attaches pg-boss and
 * waits for it to be running (which also resumes jobs a previous run left behind). Rejects if the database is unreachable.
 */
export async function startWebsiteGenerationJobs(options: {
    db: PgDatabase<PgQueryResultHKT, any>;
    connection: PostgresConnection;
    /** Test seams. */
    queue?: Pick<JobQueue, 'stop'> & { attach(next: JobQueue): Promise<void> };
    attachStore?: (store: GenerationJobStore) => void;
    createQueue?: (connection: PostgresConnection) => JobQueue & { ready?(): Promise<void> };
}): Promise<void> {
    const {
        db,
        connection,
        queue = jobQueue,
        attachStore = attachGenerationJobStore,
        createQueue = c => new PgBossJobQueue(c),
    } = options;

    await DrizzleGenerationJobStore.ensureTable(db);
    attachStore(new DrizzleGenerationJobStore(db));

    const backend = createQueue(connection);
    await queue.attach(backend);
    await backend.ready?.();
}
