import { isDesktopMode } from '@/config/desktop.config';
import { setDesktopConnection } from '@/libs/drizzleClient.lib';
import logger from '@/utils/logger';
import { readiness } from '@/desktop/readiness';
import { ensureLearner } from '@/desktop/learner';
import { openDesktopDatabase, type DesktopDatabase } from '@/desktop/db/desktopDatabase';
import { jobQueue, PgBossJobQueue, type JobQueue } from '@/libs/queue';
import { attachGenerationJobStore } from '@/services/generative/v3/generationJobStore.provider';
import { DrizzleGenerationJobStore } from '@/services/generative/v3/drizzleGenerationJobStore';
import { localEmbedder, type TextEmbedder } from '@/embedding';
import { startBackgroundReembedding, type BackgroundReembedding } from '@/services/embedding/reembedding';

let opened: DesktopDatabase | null = null;
let reembedding: BackgroundReembedding | null = null;

/** The background re-embedding started by the last startDesktopDatabase, if any (tests). */
export const backgroundReembedding = (): BackgroundReembedding | null => reembedding;

/**
 * Local Service startup step: in desktop mode, open and migrate the Learner's database in
 * DOZU_DATA_DIR and make it the connection `drizzleClient` hands out. Await it before the
 * HTTP server starts listening, so no request ever sees an unmigrated database. A failure
 * rejects (with a message fit to show the Learner); the caller must not start serving.
 * Outside desktop mode (the Website) it does nothing.
 */
export async function startDesktopDatabase(
    env: NodeJS.ProcessEnv = process.env,
    deps: { createJobQueue?: (database: DesktopDatabase) => JobQueue; embedder?: TextEmbedder } = {}
): Promise<void> {
    if (!isDesktopMode(env)) return;
    if (opened) return;

    const dataDir = env.DOZU_DATA_DIR;
    if (!dataDir) throw new Error('DOZU_DATA_DIR is required in desktop mode');

    opened = await openDesktopDatabase({ dataDir });
    setDesktopConnection(opened.db);

    // The Learner owns every record, so their row must exist before anything is served or any job runs.
    await ensureLearner(opened.db);

    // Generation jobs live in the database: their status rows first, then the queue, whose startup resumes or fails
    // whatever the previous Local Service left running (and tells the listeners, which write the status rows).
    attachGenerationJobStore(new DrizzleGenerationJobStore(opened.db));
    const queue = deps.createJobQueue?.(opened) ?? new PgBossJobQueue(opened.client, { log: line => logger.info(line) });
    await jobQueue.attach(queue);
    if (queue instanceof PgBossJobQueue) await queue.ready();

    readiness.markDatabaseReady();
    logger.info('Desktop database opened and migrated');

    // Vectors made by an older embedding model are embedded again in the background; serving does not wait for it.
    reembedding = startBackgroundReembedding({
        embedder: deps.embedder ?? localEmbedder,
        log: line => logger.info(line),
        onError: error => logger.warn('Re-embedding stopped; it resumes at the next launch', { error: String(error) }),
    });
}

/** Closes the desktop database (graceful shutdown). Safe to call when it was never opened. */
export async function stopDesktopDatabase(): Promise<void> {
    if (!opened) return;
    const closing = opened;
    opened = null;
    readiness.markDatabaseClosed();
    await reembedding?.stop(); // finishes the batch in progress while the database is still open
    reembedding = null;
    await jobQueue.stop(); // lets a running generation finish, and must happen while the database is still open
    setDesktopConnection(null);
    await closing.close();
}
