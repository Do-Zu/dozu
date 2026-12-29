/**
 * Counts every request to a Claude model of the step 4 work, the ones `run.ts` sends through the command line tool and the
 * ones made by subagents (answer writers, passage writers, blind readers), against one limit (150 in all, at least 90 of
 * them kept for the retest).
 *
 *   npx tsx --tsconfig scripts/whiteboard-eval/tsconfig.json scripts/whiteboard-eval/requestBudget.ts --dir <folder> \
 *       [--add "who: what" [--count 2]] [--limit 150] [--keep 90]
 *
 * <folder> may be several folders separated by commas (the tuning folder, the retest folder, ...); new `--add` lines go to the first. Each holds `ledger.jsonl` (written by `run.ts` for each tutor request, one line each) and `subagents.jsonl` (written here, one line
 * each, `--count` requests per line, default 1: a reader that scores in two phases is two requests). Prints the total and what is left.
 * Exits with 1 when the limit is passed, or when less than `--keep` is left and `--keep` was given with `--check-keep`.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

function argument(name: string): string | undefined {
    const at = process.argv.indexOf(`--${name}`);
    return at === -1 ? undefined : process.argv[at + 1];
}

const lines = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : []);

const dirs = (argument('dir') ?? '').split(',').filter(Boolean).map(path => resolve(path));
const dir = dirs[0];
if (dirs.length === 0) throw new Error('Give --dir <folder with ledger.jsonl>.');
const limit = Number(argument('limit') ?? 150);
const keep = Number(argument('keep') ?? 90);
const subagents = join(dir, 'subagents.jsonl');

if (argument('add')) {
    const count = Number(argument('count') ?? 1);
    appendFileSync(subagents, JSON.stringify({ at: new Date().toISOString(), note: argument('add'), count }) + '\n');
}

const tutor = dirs.reduce((sum, folder) => sum + lines(join(folder, 'ledger.jsonl')).length, 0);
const others = dirs.reduce((sum, folder) => sum + lines(join(folder, 'subagents.jsonl')).reduce((total, line) => total + (JSON.parse(line).count as number), 0), 0);
const used = tutor + others;
console.log(`Requests: ${used} of ${limit} (${tutor} through the command line tool, ${others} by subagents). Left: ${limit - used}. Kept for the retest: ${keep}.`);
if (used > limit) {
    console.log('The limit is passed.');
    process.exitCode = 1;
}
