import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/desktop/db/schema';
import { acquireDataDirLock } from '@/desktop/db/dataDirLock';
import { DESKTOP_BACKUPS_DIRNAME, listBackups, readBackup, writeBackup, type BackupKind } from '@/desktop/db/backups';

export type DesktopSchema = typeof schema;
export type DesktopDb = PgliteDatabase<DesktopSchema>;

/**
 * Where the migration files live. Next to this file when run from source or from `dist`;
 * a bundled or packaged build must pass `migrationsFolder` to openDesktopDatabase explicitly.
 */
export const DESKTOP_MIGRATIONS_FOLDER = path.resolve(__dirname, 'migrations');

/** Folder under DOZU_DATA_DIR that holds the PGlite database files. */
export const DESKTOP_DATABASE_DIRNAME = 'database';

export class DesktopDatabaseMigrationError extends Error {
    constructor(message: string, options?: { cause?: unknown }) {
        super(message, options);
        this.name = 'DesktopDatabaseMigrationError';
    }
}

export interface DesktopDatabase {
    db: DesktopDb;
    /** The PGlite instance, for raw SQL and for closing. */
    client: PGlite;
    /** Takes a backup now and returns its file. Backups run one at a time. */
    backupNow(): Promise<string>;
    /** Backs up (unless backups are off), stops the timer, closes the database and releases the folder lock. */
    close(): Promise<void>;
    /** The backup this launch restored from because the database folder would not open; otherwise undefined. */
    restoredFrom?: string;
    /** True when a lock left by a crashed Local Service was found and taken over. */
    recoveredStaleLock: boolean;
}

export interface BackupOptions {
    /** Time between automatic backups. Default 15 minutes. */
    intervalMs?: number;
    /** How many backups to keep (periodic, exit and manual share one rotation). Default 8. */
    keep?: number;
}

export interface OpenDesktopDatabaseOptions {
    /** Absolute per-user data directory (DOZU_DATA_DIR). */
    dataDir: string;
    migrationsFolder?: string;
    /** Periodic and on-exit backups; `false` turns both off (backupNow still works). */
    backup?: BackupOptions | false;
    log?: (line: string) => void;
}

const rootMessage = (error: unknown): string => {
    const cause = (error as { cause?: unknown })?.cause;
    if (cause) return rootMessage(cause);
    return error instanceof Error ? error.message : String(error);
};

const DEFAULT_BACKUP_INTERVAL_MS = 15 * 60_000;
const DEFAULT_BACKUPS_TO_KEEP = 8;

const isNonEmptyFolder = (dir: string): boolean => {
    try {
        return fs.readdirSync(dir).length > 0;
    } catch {
        return false;
    }
};

/** PGlite quietly starts a new empty database in a folder that has files but no PG_VERSION; that is damage. */
const looksDamaged = (databaseDir: string): boolean =>
    isNonEmptyFolder(databaseDir) && !fs.existsSync(path.join(databaseDir, 'PG_VERSION'));

async function createClient(databaseDir: string, loadDataDir?: Blob): Promise<PGlite> {
    const client = await PGlite.create({ dataDir: databaseDir, extensions: { vector }, ...(loadDataDir ? { loadDataDir } : {}) });
    try {
        await client.query('select 1');
        return client;
    } catch (error) {
        await client.close().catch(() => undefined);
        throw error;
    }
}

/**
 * The database folder will not open. Sets it aside as `database.damaged-<time>` (never deleted: the Learner or
 * support may still recover something from it) and rebuilds the database from the newest backup that loads.
 */
async function restoreFromBackup(
    dataDir: string,
    databaseDir: string,
    openError: unknown,
    log: (line: string) => void,
): Promise<{ client: PGlite; file: string }> {
    const backups = await listBackups(path.join(dataDir, DESKTOP_BACKUPS_DIRNAME));
    if (backups.length === 0) {
        throw new Error(
            `Dozu could not open its database and there is no backup to restore. The database folder is left as it is: ${databaseDir}. ` +
                `Details: ${rootMessage(openError)}`,
            { cause: openError },
        );
    }
    const aside = `${databaseDir}.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    await fs.promises.rename(databaseDir, aside);
    log(`database would not open (${rootMessage(openError)}); kept it as ${aside}`);
    for (const file of backups) {
        try {
            const client = await createClient(databaseDir, await readBackup(file));
            log(`database restored from backup ${file}`);
            return { client, file };
        } catch (error) {
            log(`backup ${file} could not be restored: ${rootMessage(error)}`);
            await fs.promises.rm(databaseDir, { recursive: true, force: true });
        }
    }
    await fs.promises.rename(aside, databaseDir);
    throw new Error(
        `Dozu could not open its database and none of its ${backups.length} backup(s) could be restored. ` +
            `The database folder is left as it is: ${databaseDir}. Details: ${rootMessage(openError)}`,
        { cause: openError },
    );
}

/**
 * Opens (creating on first launch) the Learner's PGlite database in `<dataDir>/database`
 * and applies every pending migration. Call once per launch, in the Local Service process
 * only (ADR 0008: PGlite has no locking, and it is a single connection, so no transaction
 * may span an LLM call or other long work).
 *
 * - Takes the data-folder lock first; a second opener gets DataDirLockedError and never touches the files.
 * - If the database folder will not open, restores the newest backup (see restoreFromBackup).
 * - Backs up every `backup.intervalMs` and on close(), keeping the newest `backup.keep` (ADR 0008: PGlite
 *   never fsyncs, so a backup is the only protection against power loss).
 *
 * Drizzle applies all pending migrations in one transaction, so a failing migration leaves
 * the database exactly as it was; the error then says so. That is not a reason to restore a backup.
 */
export async function openDesktopDatabase(options: OpenDesktopDatabaseOptions): Promise<DesktopDatabase> {
    const { dataDir, migrationsFolder = DESKTOP_MIGRATIONS_FOLDER, backup, log = () => undefined } = options;
    if (!path.isAbsolute(dataDir)) {
        throw new Error('DOZU_DATA_DIR must be an absolute writable directory');
    }

    const lock = await acquireDataDirLock(dataDir);
    if (lock.recoveredStaleLock) log('recovered a stale data folder lock left by a crashed Dozu process');
    let client: PGlite | undefined;
    try {
        const databaseDir = path.join(dataDir, DESKTOP_DATABASE_DIRNAME);
        const backupsDir = path.join(dataDir, DESKTOP_BACKUPS_DIRNAME);
        fs.mkdirSync(path.dirname(databaseDir), { recursive: true });

        let restoredFrom: string | undefined;
        try {
            if (looksDamaged(databaseDir)) throw new Error('the database folder has files but no PG_VERSION');
            fs.mkdirSync(databaseDir, { recursive: true });
            client = await createClient(databaseDir);
        } catch (openError) {
            const restored = await restoreFromBackup(dataDir, databaseDir, openError, log);
            client = restored.client;
            restoredFrom = restored.file;
        }
        const opened = client;

        await opened.exec('CREATE EXTENSION IF NOT EXISTS vector');
        const db = drizzle(opened, { schema });
        try {
            await migrate(db, { migrationsFolder });
        } catch (error) {
            throw new DesktopDatabaseMigrationError(
                `Dozu could not update its database. The update runs as a single step that is undone on ` +
                    `failure, so your data should be as it was before this launch. ` +
                    `Details: ${rootMessage(error)}`,
                { cause: error }
            );
        }

        const backupSettings = backup === false ? undefined : (backup ?? {});
        const keep = backupSettings?.keep ?? DEFAULT_BACKUPS_TO_KEEP;
        let queue: Promise<unknown> = Promise.resolve();
        const backupNow = (kind: BackupKind = 'manual'): Promise<string> => {
            const run = queue.then(() => writeBackup(opened, backupsDir, kind, keep));
            queue = run.catch(() => undefined);
            return run;
        };
        let timer: NodeJS.Timeout | undefined;
        if (backupSettings) {
            timer = setInterval(() => {
                backupNow('periodic').catch(error => log(`periodic backup failed: ${rootMessage(error)}`));
            }, backupSettings.intervalMs ?? DEFAULT_BACKUP_INTERVAL_MS);
            timer.unref();
        }

        let closed = false;
        const close = async () => {
            if (closed) return;
            closed = true;
            if (timer) clearInterval(timer);
            try {
                await queue;
                if (backupSettings) await backupNow('exit');
            } catch (error) {
                log(`backup on exit failed: ${rootMessage(error)}`); // never keep the folder locked over it
            }
            try {
                await opened.close();
            } finally {
                await lock.release();
            }
        };

        return {
            db,
            client: opened,
            backupNow: () => backupNow('manual'),
            close,
            restoredFrom,
            recoveredStaleLock: lock.recoveredStaleLock,
        };
    } catch (error) {
        await client?.close().catch(() => undefined);
        await lock.release();
        throw error;
    }
}
