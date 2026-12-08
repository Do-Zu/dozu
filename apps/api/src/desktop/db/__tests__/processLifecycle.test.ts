import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDesktopDatabase } from '@/desktop/db/desktopDatabase';
import { DATA_DIR_LOCK_FILENAME } from '@/desktop/db/dataDirLock';

jest.setTimeout(240_000);

const apiRoot = path.resolve(__dirname, '..', '..', '..', '..');
const tsx = path.join(apiRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const fixture = path.join(__dirname, 'fixtures', 'owner.ts');

interface Owner {
    child: ChildProcessWithoutNullStreams;
    output: () => string;
    lastAcked: () => number;
    exited: Promise<number | null>;
}

const startOwner = (dataDir: string, mode: 'write' | 'once'): Owner => {
    const child = spawn(process.execPath, [tsx, fixture, dataDir, mode], { cwd: apiRoot });
    let text = '';
    child.stdout.on('data', d => (text += String(d)));
    child.stderr.on('data', d => (text += String(d)));
    const exited = new Promise<number | null>(resolve => child.on('exit', code => resolve(code)));
    const lastAcked = () => {
        const all = [...text.matchAll(/acked (\d+)/g)];
        return all.length ? Number(all[all.length - 1][1]) : 0;
    };
    return { child, output: () => text, lastAcked, exited };
};

const until = async (condition: () => boolean, ms = 90_000) => {
    const deadline = Date.now() + ms;
    while (!condition()) {
        if (Date.now() > deadline) throw new Error('timed out waiting');
        await new Promise(resolve => setTimeout(resolve, 100));
    }
};

let dataDir: string;
const owners: Owner[] = [];
beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-tiến-trình-'));
});
afterEach(async () => {
    for (const o of owners.splice(0)) {
        o.child.kill('SIGKILL');
        await o.exited;
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('real processes on one data folder (non-ASCII path)', () => {
    it('never lets two processes open the database: the second is refused while the first keeps every commit', async () => {
        const first = startOwner(dataDir, 'write');
        owners.push(first);
        await until(() => first.lastAcked() >= 20);

        const second = startOwner(dataDir, 'once');
        owners.push(second);
        expect(await second.exited).toBe(3);
        expect(second.output()).toMatch(/REFUSED DataDirLockedError: .*already open in another Dozu process \(pid \d+/);
        expect(second.output()).not.toMatch(/opened pid=/);

        const before = first.lastAcked();
        await until(() => first.lastAcked() >= before + 20); // still writing, unharmed
        first.child.kill('SIGKILL');
        await first.exited;
        const acknowledged = first.lastAcked();

        const verify = await openDesktopDatabase({ dataDir, backup: false });
        try {
            const { rows } = await verify.client.query<{ n: number; max: number }>(
                `select count(*)::int as n, max(substring(name from 2)::int)::int as max from topics`
            );
            expect(rows[0].n).toBe(acknowledged); // no acknowledged commit lost, none duplicated
            expect(rows[0].max).toBe(acknowledged);
        } finally {
            await verify.close();
        }
    });

    it('recovers after a hard kill: the stale lock is taken over and every acknowledged commit is there', async () => {
        const first = startOwner(dataDir, 'write');
        owners.push(first);
        await until(() => first.lastAcked() >= 50);
        first.child.kill('SIGKILL'); // no chance to run close() or release the lock
        await first.exited;
        const acknowledged = first.lastAcked();
        expect(fs.existsSync(path.join(dataDir, DATA_DIR_LOCK_FILENAME))).toBe(true); // left behind by the crash

        const relaunch = startOwner(dataDir, 'write');
        owners.push(relaunch);
        await until(() => relaunch.lastAcked() > acknowledged);

        expect(relaunch.output()).toMatch(/opened pid=\d+ recoveredStaleLock=true/);
        // the relaunch counted the rows it found and continued from there
        expect(relaunch.output()).toContain(`acked ${acknowledged + 1}`);
    });
});
