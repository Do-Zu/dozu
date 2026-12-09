import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

jest.setTimeout(300_000);

const apiRoot = path.resolve(__dirname, '..', '..', '..');
const tsx = path.join(apiRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const fixture = path.join(__dirname, 'fixtures', 'generationProcess.ts');

interface Run {
    child: ChildProcessWithoutNullStreams;
    output: () => string;
    exited: Promise<number | null>;
}

const start = (args: string[]): Run => {
    const child = spawn(process.execPath, [tsx, fixture, ...args], { cwd: apiRoot, env: { ...process.env, LOG_LEVEL: 'error' } });
    let text = '';
    child.stdout.on('data', d => (text += String(d)));
    child.stderr.on('data', d => (text += String(d)));
    const exited = new Promise<number | null>(resolve => child.on('exit', code => resolve(code)));
    return { child, output: () => text, exited };
};

const until = async (condition: () => boolean, ms = 150_000) => {
    const deadline = Date.now() + ms;
    while (!condition()) {
        if (Date.now() > deadline) throw new Error('timed out waiting');
        await new Promise(resolve => setTimeout(resolve, 100));
    }
};

/** An OpenAI-compatible server. The first completion request never gets an answer; later ones do. */
const startFakeLlm = async () => {
    let requests = 0;
    const server = http.createServer((req, res) => {
        requests += 1;
        if (requests === 1) return; // the Local Service is killed while waiting on this one
        req.resume();
        res.setHeader('content-type', 'application/json');
        res.end(
            JSON.stringify({
                id: 'x',
                object: 'chat.completion',
                choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: '[{"q":"Q","a":"A","type":"term"}]' } }],
            })
        );
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    return { baseUrl: `http://127.0.0.1:${port}/v1`, requests: () => requests, close: () => {
            server.closeAllConnections();
            server.close();
        },
    };
};

let dataDir: string;
const running: Run[] = [];
beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-sinh-nội-dung-'));
});
afterEach(async () => {
    for (const run of running.splice(0)) {
        run.child.kill('SIGKILL');
        await run.exited;
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('a generation while the Local Service is killed and started again', () => {
    it('finishes after the relaunch: the job resumes and the web client still polls "completed" with the data', async () => {
        const llm = await startFakeLlm();
        try {
            const first = start([dataDir, llm.baseUrl, 'register']);
            running.push(first);
            await until(() => first.output().includes('registered ') || first.output().includes('FAILED'));
            await until(() => llm.requests() === 1);
            const jobId = /registered ([0-9a-f-]{36}) status=register/.exec(first.output())?.[1];
            expect(jobId).toBeDefined();

            first.child.kill('SIGKILL'); // mid-job: the LLM has not answered
            await first.exited;

            const second = start([dataDir, llm.baseUrl, 'resume', jobId!]);
            running.push(second);
            await until(() => second.output().includes('closed') || second.output().includes('FAILED'));

            expect(second.output()).not.toContain('FAILED');
            const finalStatus = second
                .output()
                .split(String.fromCharCode(10))
                .filter(l => l.startsWith('status '))
                .map(l => JSON.parse(l.slice('status '.length)))
                .pop();
            expect(finalStatus).toEqual({ jobId, status: 'completed', data: [{ q: 'Q', a: 'A', type: 'term' }] });
            expect(llm.requests()).toBe(2);
        } finally {
            llm.close();
        }
    });
});
