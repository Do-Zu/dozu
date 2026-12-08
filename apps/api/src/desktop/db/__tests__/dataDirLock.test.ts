import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
    acquireDataDirLock,
    defaultProcessStartTime,
    DataDirLockedError,
    DATA_DIR_LOCK_FILENAME,
} from '@/desktop/db/dataDirLock';

jest.setTimeout(120_000);

// Non-ASCII on purpose (ADR 0008).
let dataDir: string;
beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-khóa-'));
});
afterEach(() => {
    fs.rmSync(dataDir, { recursive: true, force: true });
});

const lockPath = () => path.join(dataDir, DATA_DIR_LOCK_FILENAME);
const writeLock = (record: object | string, ageMs = 0) => {
    fs.writeFileSync(lockPath(), typeof record === 'string' ? record : JSON.stringify(record));
    const when = new Date(Date.now() - ageMs);
    fs.utimesSync(lockPath(), when, when);
};
const HOUR = 60 * 60 * 1000;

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
        expect(fs.readdirSync(dataDir)).toEqual([]); // no temp files left behind
    });

    it('is written complete the moment it exists (never an empty or partial file)', async () => {
        const lock = await acquireDataDirLock(dataDir);
        try {
            expect(JSON.parse(fs.readFileSync(lockPath(), 'utf8'))).toMatchObject({ pid: process.pid });
        } finally {
            await lock.release();
        }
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
        await (await acquireDataDirLock(dataDir)).release();
    });

    it('recovers a stale lock left by a process that is gone', async () => {
        writeLock({ pid: await deadPid(), token: 'old', startedAt: new Date().toISOString() });
        const lock = await acquireDataDirLock(dataDir);
        expect(lock.recoveredStaleLock).toBe(true);
        await lock.release();
    });

    it('keeps honouring a live owner whose file is hours old (laptop slept, event loop stalled)', async () => {
        writeLock({ pid: process.ppid, token: 'sleeper', startedAt: new Date(Date.now() - 2 * HOUR).toISOString() }, 2 * HOUR);
        await expect(acquireDataDirLock(dataDir, { processStartTime: () => Date.now() - 3 * HOUR })).rejects.toBeInstanceOf(DataDirLockedError);
        expect(fs.existsSync(lockPath())).toBe(true);
    });

    describe('a pid that is alive but may belong to a different process now', () => {
        const record = { pid: process.ppid, token: 'old-owner', startedAt: '2026-01-01T10:00:00.000Z' };

        it('is stale when that pid started after the lock was written (pid reused after a crash or reboot)', async () => {
            writeLock(record);
            const lock = await acquireDataDirLock(dataDir, { processStartTime: () => Date.parse('2026-01-01T12:00:00.000Z') });
            expect(lock.recoveredStaleLock).toBe(true);
            await lock.release();
        });

        it('is the owner when that pid started before the lock was written', async () => {
            writeLock(record);
            await expect(
                acquireDataDirLock(dataDir, { processStartTime: () => Date.parse('2026-01-01T09:59:00.000Z') })
            ).rejects.toBeInstanceOf(DataDirLockedError);
        });

        it('is the owner when its start time cannot be read (never guess a live process is dead)', async () => {
            writeLock(record);
            const refused = acquireDataDirLock(dataDir, { processStartTime: () => undefined });
            await expect(refused).rejects.toThrow(/delete .*dozu\.lock/i);
        });
    });

    it('can read the real start time of a process on this platform', async () => {
        const child = spawn(process.execPath, ['-e', 'setTimeout(()=>{}, 20000)']);
        try {
            await new Promise(resolve => setTimeout(resolve, 300));
            const started = defaultProcessStartTime(child.pid!);
            expect(started).toBeDefined();
            expect(Math.abs(started! - Date.now())).toBeLessThan(60_000);
        } finally {
            child.kill();
        }
    });

    describe('a lock file that cannot be parsed', () => {
        it('is treated as being written right now when it is young (another opener is mid-create)', async () => {
            writeLock('', 0);
            await expect(acquireDataDirLock(dataDir)).rejects.toBeInstanceOf(DataDirLockedError);
        });

        it('is recovered when it is old (a crash while writing it)', async () => {
            writeLock('{"pid": 12', HOUR);
            const lock = await acquireDataDirLock(dataDir);
            expect(lock.recoveredStaleLock).toBe(true);
            await lock.release();
        });
    });

    it('does not delete a lock that another owner has since taken', async () => {
        const lock = await acquireDataDirLock(dataDir);
        writeLock({ pid: process.pid, token: 'taken-over', startedAt: 'x' });
        await lock.release();
        expect(fs.existsSync(lockPath())).toBe(true);
    });

    describe('while held', () => {
        it('puts the lock file back when something deletes it', async () => {
            const problems: string[] = [];
            const lock = await acquireDataDirLock(dataDir, { watchMs: 40, onProblem: m => problems.push(m) });
            try {
                fs.rmSync(lockPath());
                await new Promise(resolve => setTimeout(resolve, 300));
                expect(JSON.parse(fs.readFileSync(lockPath(), 'utf8')).pid).toBe(process.pid);
                expect(problems.join()).toMatch(/removed/i);
            } finally {
                await lock.release();
            }
        });

        it('reports it when another live process has taken the lock over', async () => {
            const problems: string[] = [];
            const lock = await acquireDataDirLock(dataDir, { watchMs: 40, onProblem: m => problems.push(m) });
            try {
                writeLock({ pid: process.ppid, token: 'usurper', startedAt: new Date().toISOString() });
                await new Promise(resolve => setTimeout(resolve, 300));
                expect(problems.join()).toMatch(/taken over|another/i);
                expect(JSON.parse(fs.readFileSync(lockPath(), 'utf8')).token).toBe('usurper'); // not fought over
            } finally {
                await lock.release();
            }
        });
    });
});

describe('two openers that both judged the same lock stale', () => {
    it('never delete the lock the other one has just taken', async () => {
        writeLock({ pid: await deadPid(), token: 'crashed', startedAt: new Date().toISOString() });
        const rival = { pid: process.ppid, token: 'rival', startedAt: new Date().toISOString() };

        const ours = acquireDataDirLock(dataDir, {
            processStartTime: () => Date.parse(rival.startedAt) - 1000,
            // the rival wins the race inside our window: it replaces the stale file with its own live lock
            afterJudgedStale: () => {
                fs.rmSync(lockPath());
                fs.writeFileSync(lockPath(), JSON.stringify(rival));
            },
        });

        await expect(ours).rejects.toBeInstanceOf(DataDirLockedError);
        expect(JSON.parse(fs.readFileSync(lockPath(), 'utf8')).token).toBe('rival');
    });
});

describe('several real processes taking one stale lock at the same instant', () => {
    const apiRoot = path.resolve(__dirname, '..', '..', '..', '..');
    const tsx = path.join(apiRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    const fixture = path.join(__dirname, 'fixtures', 'lockContender.ts');

    it('lets exactly one of them in', async () => {
        writeLock({ pid: await deadPid(), token: 'crashed', startedAt: new Date().toISOString() });
        const startAt = Date.now() + 9000; // tsx start-up is slow under load; everyone must be ready before this instant
        const contenders = Array.from({ length: 5 }, () => {
            const child = spawn(process.execPath, [tsx, fixture, dataDir, String(startAt), '12000'], { cwd: apiRoot });
            let out = '';
            child.stdout.on('data', d => (out += String(d)));
            child.stderr.on('data', d => (out += String(d)));
            return new Promise<string>(resolve => child.on('exit', () => resolve(out)));
        });

        const outputs = await Promise.all(contenders);

        const winners = outputs.filter(o => o.includes('GOT'));
        expect(outputs.filter(o => !o.includes('GOT') && !o.includes('REFUSED')).length).toBe(0); // nobody crashed
        expect(winners).toHaveLength(1);
        expect(winners[0]).toContain('recovered=true');
    });
});
