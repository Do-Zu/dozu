import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Lock file inside DOZU_DATA_DIR. Held by the one process that has the PGlite database open. */
export const DATA_DIR_LOCK_FILENAME = 'dozu.lock';
/** Short-lived guard held while a stale lock is being replaced, so two takers cannot delete each other's lock. */
const TAKEOVER_FILENAME = 'dozu.lock.takeover';

export class DataDirLockedError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'DataDirLockedError';
    }
}

export interface DataDirLockOptions {
    /** How often the owner checks that its lock file is still there and still its own. Default 10 s. */
    watchMs?: number;
    /** Called when the owner finds its lock removed (it is put back) or taken over by another live process. */
    onProblem?: (message: string) => void;
    /**
     * Start time (epoch ms) of a process, or undefined when it cannot be read. Used only to tell a lock whose pid
     * was reused by an unrelated process after a crash or reboot from a lock whose owner is really still running.
     */
    processStartTime?: (pid: number) => number | undefined;
    /** An unparseable lock file younger than this is assumed to be mid-write by another opener. Default 5 s. */
    unparseableGraceMs?: number;
    /** Test seam: runs after this opener judged the lock stale and before it removes it (the race window). */
    afterJudgedStale?: () => void;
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

interface LockFile {
    raw: string;
    record: LockRecord | null;
    mtimeMs: number;
}

const pidAlive = (pid: number): boolean => {
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return (error as NodeJS.ErrnoException).code === 'EPERM'; // exists, owned by someone else
    }
};

/** When the process with this pid started, or undefined if the platform will not say. Only used on lock contention. */
export function defaultProcessStartTime(pid: number): number | undefined {
    try {
        if (pid === process.pid) return Date.now() - process.uptime() * 1000;
        if (process.platform === 'win32') {
            const out = execFileSync(
                'powershell.exe',
                ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${pid}).StartTime.ToUniversalTime().ToString('o')`],
                { encoding: 'utf8', timeout: 10_000, windowsHide: true }
            ).trim();
            const ms = Date.parse(out);
            return Number.isNaN(ms) ? undefined : ms;
        }
        if (process.platform === 'linux') {
            const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
            const afterName = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
            const startTicks = Number(afterName[19]); // field 22 of the line
            const bootSeconds = Number(/^btime (\d+)/m.exec(fs.readFileSync('/proc/stat', 'utf8'))?.[1]);
            return (bootSeconds + startTicks / 100) * 1000; // CLK_TCK is 100 on every mainstream Linux
        }
        const out = execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', timeout: 5000 }).trim();
        const ms = Date.parse(out);
        return Number.isNaN(ms) ? undefined : ms;
    } catch {
        return undefined;
    }
}

const readLock = (file: string): LockFile | null => {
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

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * Creates the lock file with its complete content in one atomic step: the record is written to a private temp
 * file and hard-linked into place, which fails if the lock exists. Another opener therefore never sees an
 * empty or partial lock. Where hard links are unavailable it falls back to exclusive create.
 */
function createLockFile(file: string, record: LockRecord): boolean {
    const temp = `${file}.${record.token}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(record));
    try {
        fs.linkSync(temp, file);
        return true;
    } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'EEXIST') return false;
        if (code !== 'EPERM' && code !== 'ENOSYS' && code !== 'ENOTSUP' && code !== 'EOPNOTSUPP') throw error;
        try {
            fs.writeFileSync(file, JSON.stringify(record), { flag: 'wx' });
            return true;
        } catch (inner) {
            if ((inner as NodeJS.ErrnoException).code === 'EEXIST') return false;
            throw inner;
        }
    } finally {
        fs.rmSync(temp, { force: true });
    }
}

/** Runs `work` while holding the takeover guard. A guard left by a crashed taker is ignored after 10 s. */
async function withTakeoverGuard<T>(guard: string, work: () => T): Promise<T> {
    for (let attempt = 0; ; attempt++) {
        try {
            fs.writeFileSync(guard, String(process.pid), { flag: 'wx' });
            break;
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
            const age = Date.now() - (fs.statSync(guard, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
            if (age > 10_000) fs.rmSync(guard, { force: true });
            else if (attempt > 500) throw new DataDirLockedError(`Could not take over the data folder lock: ${guard} is busy`);
            else await sleep(20);
        }
    }
    try {
        return work();
    } finally {
        fs.rmSync(guard, { force: true });
    }
}

/**
 * Takes the lock on the data folder, or throws DataDirLockedError when a live process owns it.
 * PGlite has no locking and silently loses commits when two processes share a folder (ADR 0008),
 * so this is the guard that stops a second opener before it touches the database.
 *
 * A lock is stale only when its owner is provably gone: the pid no longer exists, or the pid now belongs to a
 * process that started after the lock was written (the OS reused it). A live owner is never displaced because
 * its file looks old: a sleeping laptop or a long synchronous PGlite call stops timers without ending the owner.
 */
export async function acquireDataDirLock(dataDir: string, options: DataDirLockOptions = {}): Promise<DataDirLock> {
    const {
        watchMs = 10_000,
        onProblem = () => undefined,
        processStartTime = defaultProcessStartTime,
        unparseableGraceMs = 5000,
        afterJudgedStale,
    } = options;
    const file = path.join(dataDir, DATA_DIR_LOCK_FILENAME);
    const guard = path.join(dataDir, TAKEOVER_FILENAME);
    const record: LockRecord = { pid: process.pid, token: randomUUID(), startedAt: new Date().toISOString() };
    fs.mkdirSync(dataDir, { recursive: true });

    const isStale = (existing: LockFile): boolean => {
        const owner = existing.record;
        if (!owner) return Date.now() - existing.mtimeMs > unparseableGraceMs;
        if (!pidAlive(owner.pid)) return true;
        const started = processStartTime(owner.pid);
        const written = Date.parse(owner.startedAt);
        return started !== undefined && !Number.isNaN(written) && started > written + 2000;
    };

    let recoveredStaleLock = false;
    for (let attempt = 0; ; attempt++) {
        if (createLockFile(file, record)) break;
        const existing = readLock(file);
        if (!existing) continue; // released between our two calls
        if (!isStale(existing)) {
            const owner = existing.record;
            throw new DataDirLockedError(
                owner
                    ? `Dozu's data folder is already open in another Dozu process (pid ${owner.pid}, started ${owner.startedAt}). ` +
                          `Close the other Dozu window first. If no Dozu is running, delete ${file} and start again. Folder: ${dataDir}`
                    : `Dozu's data folder is being opened by another Dozu process right now. Try again in a moment. Folder: ${dataDir}`
            );
        }
        if (attempt > 20) throw new DataDirLockedError(`Could not take over the stale lock file ${file}`);
        afterJudgedStale?.();
        // Only one taker at a time removes a stale lock, and only the exact file it judged stale.
        const removed = await withTakeoverGuard(guard, () => {
            if (readLock(file)?.raw !== existing.raw) return false;
            fs.rmSync(file, { force: true });
            return true;
        });
        if (removed) recoveredStaleLock = true;
    }

    const ours = () => readLock(file)?.record?.token === record.token;
    let watching = true;
    const timer = setInterval(() => {
        if (!watching) return;
        try {
            const current = readLock(file);
            if (!current) {
                if (createLockFile(file, record)) onProblem(`the data folder lock file ${file} was removed while Dozu was running; it has been put back`);
            } else if (current.record?.token !== record.token) {
                const owner = current.record;
                if (owner && owner.pid !== process.pid && pidAlive(owner.pid)) {
                    watching = false; // do not fight over it; the log is the warning
                    onProblem(`the data folder lock was taken over by another Dozu process (pid ${owner.pid}); two processes may now be using the database`);
                }
            }
        } catch {
            // the next check tries again
        }
    }, watchMs);
    timer.unref();

    let released = false;
    return {
        recoveredStaleLock,
        async release() {
            if (released) return;
            released = true;
            watching = false;
            clearInterval(timer);
            if (ours()) fs.rmSync(file, { force: true });
        },
    };
}
