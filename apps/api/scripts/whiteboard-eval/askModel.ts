/**
 * One request to a Claude model through the `claude` command line tool, for a writer or a blind reader of the retest:
 * the packet goes in alone, with a plain system prompt, no tools, no settings and no project files. The request is written
 * to `subagents.jsonl` of the budget folder, so `requestBudget.ts` counts it with the others.
 *
 *   npx tsx --tsconfig scripts/whiteboard-eval/tsconfig.json scripts/whiteboard-eval/askModel.ts --in <packet.md> --out <reply file> \
 *       --dir <budget folder> --note "who: what" [--count 1] [--system "..."]
 */
import { spawn } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

function argument(name: string): string | undefined {
    const at = process.argv.indexOf(`--${name}`);
    return at === -1 ? undefined : process.argv[at + 1];
}

const input = argument('in');
const output = argument('out');
const dir = argument('dir');
const note = argument('note');
if (!input || !output || !dir || !note) throw new Error('Give --in, --out, --dir and --note.');

const system = argument('system') ?? 'You follow the instructions in the message exactly. Write only what is asked, in the format asked.';
const count = Number(argument('count') ?? 1);
const cwd = mkdtempSync(join(tmpdir(), 'whiteboard-ask-'));
const started = Date.now();
appendFileSync(join(resolve(dir), 'subagents.jsonl'), JSON.stringify({ at: new Date().toISOString(), note, count }) + '\n');

const child = spawn('claude', ['-p', '--model', 'sonnet', '--tools', '', '--setting-sources', '', '--no-session-persistence', '--output-format', 'json', '--system-prompt', system], {
    cwd,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
});
let stdout = '';
let stderr = '';
const timer = setTimeout(() => child.kill(), 600_000);
child.stdout.setEncoding('utf8').on('data', chunk => (stdout += chunk));
child.stderr.setEncoding('utf8').on('data', chunk => (stderr += chunk));
child.on('close', code => {
    clearTimeout(timer);
    try {
        const result = JSON.parse(stdout);
        writeFileSync(resolve(output), String(result.result ?? ''));
        console.log(`ok ${note} ${Math.round((Date.now() - started) / 1000)}s ${Object.keys(result.modelUsage ?? {}).join(',')}${result.is_error ? ' (the tool reported an error)' : ''}`);
        if (result.is_error) process.exitCode = 1;
    } catch {
        console.error(`failed ${note}: exit ${code} ${stderr.slice(0, 300)} ${stdout.slice(0, 200)}`);
        process.exitCode = 1;
    }
});
child.stdin.end(readFileSync(resolve(input), 'utf8'));
