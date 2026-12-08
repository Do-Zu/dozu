import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { acquireDataDirLock, DataDirLockedError, DATA_DIR_LOCK_FILENAME } from '@/desktop/db/dataDirLock';

// Non-ASCII on purpose (ADR 0008).
let dataDir: string;
beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-khóa-'));
});
afterEach(() => {
    fs.rmSync(dataDir, { recursive: true, force: true });
});

const lockPath = () => path.join(dataDir, DATA_DIR_LOCK_FILENAME);

/** A pid that is certainly dead: a child that already exited. */
const deadPid = async (): Promise<number> => {
    const child = spawn(process.execPath, ['-e', '0']);
    await new Promise(resolve => child.on('exit', resolve));
    return child.pid!;
};

describe('the data folder lock', () => {
    it('is taken on acquire and removed on release', async () => {
        const lock = await acquireDataDirLock(dataDir);
        expect(fs.existsSync(lockPath())).toBe(true);
        await lock.release();
        expect(fs.existsSync(lockPath())).toBe(false);
    });

    it('refuses a second opener with a clear error naming the owner', async () => {
        const first = await acquireDataDirLock(dataDir);
        try {
            const second = acquireDataDirLock(dataDir);
            await expect(second).rejects.toBeInstanceOf(DataDirLockedError);
            await expect(second).rejects.toThrow(new RegExp(`already open.*${process.pid}`, 's'));
        } finally {
            await first.release();
        }
    });

    it('can be taken again after release', async () => {
        await (await acquireDataDirLock(dataDir)).release();
        const again = await acquireDataDirLock(dataDir);
        await again.release();
    });

    it('recovers a stale lock left by a process that is gone', async () => {
        fs.writeFileSync(lockPath(), JSON.stringify({ pid: await deadPid(), token: 'old', startedAt: new Date().toISOString() }));
        const lock = await acquireDataDirLock(dataDir);
        expect(lock.recoveredStaleLock).toBe(true);
        await lock.release();
    });

    it('recovers a lock file that is garbage (a crash while writing it)', async () => {
        fs.writeFileSync(lockPath(), '{"pid": 12');
        const lock = await acquireDataDirLock(dataDir);
        expect(lock.recoveredStaleLock).toBe(true);
        await lock.release();
    });

    it('treats a live pid whose heartbeat stopped long ago as stale (pid reused after a crash)', async () => {
        fs.writeFileSync(lockPath(), JSON.stringify({ pid: process.pid, token: 'someone-else', startedAt: 'x' }));
        const old = new Date(Date.now() - 60 * 60 * 1000);
        fs.utimesSync(lockPath(), old, old);
        const lock = await acquireDataDirLock(dataDir, { staleAfterMs: 5 * 60 * 1000 });
        expect(lock.recoveredStaleLock).toBe(true);
        await lock.release();
    });

    it('keeps the heartbeat fresh while held', async () => {
        const lock = await acquireDataDirLock(dataDir, { heartbeatMs: 50 });
        const old = new Date(Date.now() - 60 * 60 * 1000);
        fs.utimesSync(lockPath(), old, old);
        await new Promise(resolve => setTimeout(resolve, 200));
        expect(Date.now() - fs.statSync(lockPath()).mtimeMs).toBeLessThan(5000);
        await lock.release();
    });

    it('does not delete a lock that another owner has since taken', async () => {
        const lock = await acquireDataDirLock(dataDir);
        fs.writeFileSync(lockPath(), JSON.stringify({ pid: process.pid, token: 'taken-over', startedAt: 'x' }));
        await lock.release();
        expect(fs.existsSync(lockPath())).toBe(true);
    });
});
