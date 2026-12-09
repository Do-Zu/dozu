import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

jest.setTimeout(240_000);

const apiRoot = path.resolve(__dirname, '..', '..', '..', '..');
const tsx = path.join(apiRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const fixture = path.join(__dirname, 'fixtures', 'queueProcess.ts');
const JOB_ID = '11111111-2222-4333-8444-555555555555';

interface Run {
    child: ChildProcessWithoutNullStreams;
    output: () => string;
    exited: Promise<number | null>;
}

const start = (dataDir: string, scenario: string, retries: number, backend: string): Run => {
    const child = spawn(process.execPath, [tsx, fixture, dataDir, scenario, String(retries), backend], { cwd: apiRoot });
    let text = '';
    child.stdout.on('data', d => (text += String(d)));
    child.stderr.on('data', d => (text += String(d)));
    const exited = new Promise<number | null>(resolve => child.on('exit', code => resolve(code)));
    return { child, output: () => text, exited };
};

const until = async (condition: () => boolean, ms = 120_000) => {
    const deadline = Date.now() + ms;
    while (!condition()) {
        if (Date.now() > deadline) throw new Error('timed out waiting');
        await new Promise(resolve => setTimeout(resolve, 100));
    }
};

const line = (run: Run, prefix: string): string => run.output().split('\n').find(l => l.startsWith(prefix)) ?? '';

let dataDir: string;
const running: Run[] = [];
beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-hàng-đợi-'));
});
afterEach(async () => {
    for (const run of running.splice(0)) {
        run.child.kill('SIGKILL');
        await run.exited;
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
});

describe.each([
    ['the desktop database handle (Desktop App)', 'pglite'],
    ['a Postgres connection string (Website)', 'postgres'],
])('PgBossJobQueue on %s', (_name, backend) => {
    const launch = (scenario: string, retries = 1) => {
        const run = start(dataDir, scenario, retries, backend);
        running.push(run);
        return run;
    };
    it('runs a job and keeps its result as a row after the queue is stopped', async () => {
        const run = launch('ok');
        await until(() => run.output().includes('closed') || run.output().includes('FAILED'));

        expect(run.output()).not.toContain('FAILED');
        expect(line(run, 'settled')).toContain('"state":"succeeded","result":{"doubled":42}');
        expect(JSON.parse(line(run, 'status').slice('status '.length))).toMatchObject({
            state: 'succeeded',
            result: { doubled: 42 },
        });
    });

    it('fails a job with the handler error once its attempts are used up', async () => {
        const run = launch('fail', 2);
        await until(() => run.output().includes('closed') || run.output().includes('FAILED'));

        expect(run.output().match(/started attempt=/g)).toHaveLength(2);
        expect(line(run, 'settled')).toContain('"state":"failed","error":"provider said no"');
        expect(JSON.parse(line(run, 'status').slice('status '.length))).toMatchObject({
            state: 'failed',
            error: 'provider said no',
        });
    });

    it('resumes a job the Local Service was killed in the middle of', async () => {
        const first = launch('hang', 2);
        await until(() => first.output().includes('started attempt=1'));
        first.child.kill('SIGKILL');
        await first.exited;

        const second = launch('resume', 2);
        await until(() => second.output().includes('closed') || second.output().includes('FAILED'));

        expect(second.output()).not.toContain('FAILED');
        expect(second.output()).toContain('started attempt=2');
        expect(line(second, 'settled')).toContain(`settled ${JOB_ID} {"state":"succeeded","result":{"doubled":42}}`);
    });

    it('marks an interrupted job failed, with the reason, when it has no attempts left', async () => {
        const first = launch('hang', 1);
        await until(() => first.output().includes('started attempt=1'));
        first.child.kill('SIGKILL');
        await first.exited;

        const second = launch('resume', 1);
        await until(() => second.output().includes('closed') || second.output().includes('FAILED'));

        expect(second.output()).not.toContain('started attempt');
        expect(line(second, 'settled')).toContain('"state":"failed"');
        expect(line(second, 'settled')).toContain('stopped while this job was running');
        expect(JSON.parse(line(second, 'status').slice('status '.length))).toMatchObject({ state: 'failed' });
    });
});
