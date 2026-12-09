import { isDesktopMode } from '@/config/desktop.config';
import { setDesktopConnection } from '@/libs/drizzleClient.lib';
import logger from '@/utils/logger';
import { readiness } from '@/desktop/readiness';
import { openDesktopDatabase, type DesktopDatabase } from '@/desktop/db/desktopDatabase';

let opened: DesktopDatabase | null = null;

/**
 * Local Service startup step: in desktop mode, open and migrate the Learner's database in
 * DOZU_DATA_DIR and make it the connection `drizzleClient` hands out. Await it before the
 * HTTP server starts listening, so no request ever sees an unmigrated database. A failure
 * rejects (with a message fit to show the Learner); the caller must not start serving.
 * Outside desktop mode (the Website) it does nothing.
 */
export async function startDesktopDatabase(env: NodeJS.ProcessEnv = process.env): Promise<void> {
    if (!isDesktopMode(env)) return;
    if (opened) return;

    const dataDir = env.DOZU_DATA_DIR;
    if (!dataDir) throw new Error('DOZU_DATA_DIR is required in desktop mode');

    opened = await openDesktopDatabase({ dataDir });
    setDesktopConnection(opened.db);
    readiness.markDatabaseReady();
    logger.info('Desktop database opened and migrated');
}

/** Closes the desktop database (graceful shutdown). Safe to call when it was never opened. */
export async function stopDesktopDatabase(): Promise<void> {
    if (!opened) return;
    const closing = opened;
    opened = null;
    readiness.markDatabaseClosed();
    setDesktopConnection(null);
    await closing.close();
}
