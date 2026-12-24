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
    /** Periodic backups to keep. Default 8. */
    keep?: number;
    /** Exit backups to keep, rotated separately so periodic ones never push them out. Default 3. */
    keepExit?: number;
    /** Manual backups (backupNow) to keep. Default 3. */
    keepManual?: number;
}

export interface OpenDesktopDatabaseOptions {
    /** Absolute per-user data directory (DOZU_DATA_DIR). */
    dataDir: string;
    migrationsFolder?: string;
    /** Periodic and on-exit backups; `false` turns both off (backupNow still works). */
    backup?: BackupOptions | false;
    log?: (line: string) => void;
    /** Test seam: how PGlite is opened. Defaults to PGlite.create with pgvector. */
    openClient?: (databaseDir: string, loadDataDir?: Blob) => Promise<PGlite>;
    /** Wait between attempts to open the database folder before it is treated as damaged. Default 500 ms. */
    openRetryDelayMs?: number;
}

const rootMessage = (error: unknown): string => {
    const cause = (error as { cause?: unknown })?.cause;
    if (cause) return rootMessage(cause);
    return error instanceof Error ? error.message : String(error);
};

const DEFAULT_BACKUP_INTERVAL_MS = 15 * 60_000;
const DEFAULT_BACKUPS_TO_KEEP = 8;
const OPEN_ATTEMPTS = 3;

/** Failures that say nothing about the database files: another program holds them, the disk or memory is short. */
const TRANSIENT_CODES = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOSPC', 'EMFILE', 'ENFILE', 'ENOMEM', 'EAGAIN', 'EIO']);
const isTransientOpenError = (error: unknown): boolean => {
    const e = error as { code?: unknown; message?: unknown; cause?: unknown } | null;
    if (!e) return false;
    if (typeof e.code === 'string' && TRANSIENT_CODES.has(e.code)) return true;
    if (typeof e.message === 'string' && /\b(EBUSY|EPERM|EACCES|ENOSPC|EMFILE|ENFILE|ENOMEM|EAGAIN)\b|out of memory|no space left|being used by another process/i.test(e.message)) return true;
    return e.cause ? isTransientOpenError(e.cause) : false;
};
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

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

async function createPgliteClient(databaseDir: string, loadDataDir?: Blob): Promise<PGlite> {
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
    open: (databaseDir: string, loadDataDir?: Blob) => Promise<PGlite>,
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
            const client = await open(databaseDir, await readBackup(file));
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
 * - Backs up every `backup.intervalMs` and on close(), keeping the newest few of each kind (ADR 0008: PGlite
 *   never fsyncs, so a backup is the only protection against power loss).
 *
 * Drizzle applies all pending migrations in one transaction, so a failing migration leaves
 * the database exactly as it was; the error then says so. That is not a reason to restore a backup.
 */
export async function openDesktopDatabase(options: OpenDesktopDatabaseOptions): Promise<DesktopDatabase> {
    const { dataDir, migrationsFolder = DESKTOP_MIGRATIONS_FOLDER, backup, log = () => undefined } = options;
    const openClient = options.openClient ?? createPgliteClient;
    const retryDelayMs = options.openRetryDelayMs ?? 500;
    if (!path.isAbsolute(dataDir)) {
        throw new Error('DOZU_DATA_DIR must be an absolute writable directory');
    }

    const lock = await acquireDataDirLock(dataDir, { onProblem: message => log(`WARNING: ${message}`) });
    if (lock.recoveredStaleLock) log('recovered a stale data folder lock left by a crashed Dozu process');
    let client: PGlite | undefined;
    try {
        const databaseDir = path.join(dataDir, DESKTOP_DATABASE_DIRNAME);
        const backupsDir = path.join(dataDir, DESKTOP_BACKUPS_DIRNAME);
        fs.mkdirSync(path.dirname(databaseDir), { recursive: true });

        let restoredFrom: string | undefined;
        if (looksDamaged(databaseDir)) {
            const restored = await restoreFromBackup(dataDir, databaseDir, new Error('the database folder has files but no PG_VERSION'), log, openClient);
            client = restored.client;
            restoredFrom = restored.file;
        } else {
            fs.mkdirSync(databaseDir, { recursive: true });
            // A backup replaces a database that may hold newer data, so it is the last resort: retry first, and never
            // restore over an error that says nothing about the files (locked by antivirus, disk or memory full).
            let openError: unknown;
            for (let attempt = 1; attempt <= OPEN_ATTEMPTS && !client; attempt++) {
                try {
                    client = await openClient(databaseDir);
                } catch (error) {
                    openError = error;
                    log(`opening the database failed (attempt ${attempt}/${OPEN_ATTEMPTS}): ${rootMessage(error)}`);
                    if (attempt < OPEN_ATTEMPTS) await sleep(retryDelayMs);
                }
            }
            if (!client) {
                if (isTransientOpenError(openError)) {
                    throw new Error(
                        `Dozu could not open its database right now (${rootMessage(openError)}). Your data was not touched; ` +
                            `close other programs that may be using ${databaseDir} (antivirus, sync tools) and start Dozu again.`,
                        { cause: openError }
                    );
                }
                const restored = await restoreFromBackup(dataDir, databaseDir, openError, log, openClient);
                client = restored.client;
                restoredFrom = restored.file;
            }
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
                    (restoredFrom ? `The database had just been restored from the backup ${restoredFrom} because the previous one would not open. ` : '') +
                    `Details: ${rootMessage(error)}`,
                { cause: error }
            );
        }

        const backupSettings = backup === false ? undefined : (backup ?? {});
        const keepByKind: Record<BackupKind, number> = {
            periodic: backupSettings?.keep ?? DEFAULT_BACKUPS_TO_KEEP,
            exit: backupSettings?.keepExit ?? 3,
            manual: backupSettings?.keepManual ?? 3,
        };
        let queue: Promise<unknown> = Promise.resolve();
        const backupNow = (kind: BackupKind = 'manual'): Promise<string> => {
            const run = queue.then(() => writeBackup(opened, backupsDir, kind, keepByKind[kind]));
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
            backupNow: () => (closed ? Promise.reject(new Error('The database is closed; it cannot be backed up.')) : backupNow('manual')),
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
