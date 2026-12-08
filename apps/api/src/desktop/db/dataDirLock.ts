import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Lock file inside DOZU_DATA_DIR. Held by the one process that has the PGlite database open. */
export const DATA_DIR_LOCK_FILENAME = 'dozu.lock';

export class DataDirLockedError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'DataDirLockedError';
    }
}

export interface DataDirLockOptions {
    /** How often the owner touches the lock file. */
    heartbeatMs?: number;
    /**
     * A lock whose owner pid is alive but whose file has not been touched for this long is taken
     * over: after a crash the OS may give the dead owner's pid to an unrelated process.
     */
    staleAfterMs?: number;
}

export interface DataDirLock {
    /** True when a lock left by a crashed owner was found and taken over. */
    recoveredStaleLock: boolean;
    release(): Promise<void>;
}

interface LockRecord {
    pid: number;
    token: string;
    startedAt: string;
}

const pidAlive = (pid: number): boolean => {
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return (error as NodeJS.ErrnoException).code === 'EPERM'; // exists, owned by someone else
    }
};

const readLock = (file: string): { raw: string; record: LockRecord | null; mtimeMs: number } | null => {
    try {
        const raw = fs.readFileSync(file, 'utf8');
        const mtimeMs = fs.statSync(file).mtimeMs;
        try {
            const parsed = JSON.parse(raw);
            const ok = typeof parsed?.pid === 'number' && typeof parsed?.token === 'string';
            return { raw, record: ok ? parsed : null, mtimeMs };
        } catch {
            return { raw, record: null, mtimeMs };
        }
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
    }
};

/**
 * Takes the lock on the data folder, or throws DataDirLockedError when a live process owns it.
 * PGlite has no locking and silently loses commits when two processes share a folder (ADR 0008),
 * so this is the guard that stops a second opener before it touches the database.
 */
export async function acquireDataDirLock(dataDir: string, options: DataDirLockOptions = {}): Promise<DataDirLock> {
    const { heartbeatMs = 10_000, staleAfterMs = 5 * 60_000 } = options;
    const file = path.join(dataDir, DATA_DIR_LOCK_FILENAME);
    const record: LockRecord = { pid: process.pid, token: randomUUID(), startedAt: new Date().toISOString() };
    fs.mkdirSync(dataDir, { recursive: true });

    let recoveredStaleLock = false;
    for (let attempt = 0; ; attempt++) {
        try {
            fs.writeFileSync(file, JSON.stringify(record), { flag: 'wx' });
            break;
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        }
        const existing = readLock(file);
        if (!existing) continue; // released between our two calls
        const owner = existing.record;
        const live = owner && pidAlive(owner.pid) && Date.now() - existing.mtimeMs < staleAfterMs;
        if (live) {
            throw new DataDirLockedError(
                `Dozu's data folder is already open in another Dozu process (pid ${owner.pid}, started ${owner.startedAt}). ` +
                    `Close the other Dozu window first. Folder: ${dataDir}`,
            );
        }
        if (attempt > 3) throw new DataDirLockedError(`Could not take over the lock file ${file}`);
        // Remove only the exact stale file we judged, so a lock another process has just taken is kept.
        if (readLock(file)?.raw === existing.raw) fs.rmSync(file, { force: true });
        recoveredStaleLock = true;
    }

    const timer = setInterval(() => {
        try {
            const now = new Date();
            fs.utimesSync(file, now, now);
        } catch {
            // the next heartbeat tries again; a lost file is noticed at release
        }
    }, heartbeatMs);
    timer.unref();

    let released = false;
    return {
        recoveredStaleLock,
        async release() {
            if (released) return;
            released = true;
            clearInterval(timer);
            if (readLock(file)?.record?.token === record.token) fs.rmSync(file, { force: true });
        },
    };
}
