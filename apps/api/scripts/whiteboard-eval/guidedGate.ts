/**
 * The tools of the guided session quality test, run from the command line (nothing in the app calls them).
 *
 *   npx tsx --tsconfig scripts/whiteboard-eval/tsconfig.json scripts/whiteboard-eval/guidedGate.ts <command> ...
 *
 *   packets --runs <runs folder> --passages <passages.json> --out <folder> --seed <n>
 *       writes quiz-packet.md and quiz-key.json (rule 4), and one session-<id>.md per session (rules 1 to 3)
 *   third   --out <folder> --a <reader a json> --b <reader b json>
 *       writes third-reader-sessions.json: the sessions the first two readers split on
 *   score   --runs <runs folder> --out <folder> --a ... --b ... [--c ...] --quiz <answers json> [--needed 10] [--fast 6]
 *       prints the five rules with their numbers, and the table of sessions
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { GuidedRunRecord } from '../../src/services/whiteboard/guidedCaseRun';
import { buildQuizPacket, buildSessionPacket, gateResult, needsThirdReader, scoreQuizReader, type ReaderSession } from '../../src/services/whiteboard/guidedGate';

function argument(name: string): string | undefined {
    const at = process.argv.indexOf(`--${name}`);
    return at === -1 ? undefined : process.argv[at + 1];
}
const need = (name: string) => argument(name) ?? (() => { throw new Error(`Give --${name}.`); })();
const readJson = <T>(file: string): T => JSON.parse(readFileSync(resolve(file), 'utf8')) as T;

function loadRuns(dir: string): GuidedRunRecord[] {
    return readdirSync(resolve(dir))
        .filter(name => name.endsWith('.json'))
        .sort()
        .map(name => readJson<GuidedRunRecord>(join(dir, name)));
}

const command = process.argv[2];
const out = resolve(argument('out') ?? '.');
mkdirSync(out, { recursive: true });

if (command === 'packets') {
    const records = loadRuns(need('runs')).filter(record => record.steps.length > 0);
    const passages = Object.fromEntries(readJson<Array<{ id: string; passage: string }>>(need('passages')).map(entry => [entry.id, entry.passage]));
    const seed = Number(argument('seed') ?? 1);

    const { items, key } = buildQuizPacket(records, seed);
    const quizText = items.map(item => [`${item.id}. ${item.question}`, ...item.choices.map((choice, i) => `   ${'ABC'[i]}. ${choice}`)].join('\n')).join('\n\n');
    writeFileSync(join(out, 'quiz-packet.md'), quizText + '\n');
    writeFileSync(join(out, 'quiz-key.json'), JSON.stringify(key, null, 2));
    for (const record of records) writeFileSync(join(out, `session-${record.id}.md`), buildSessionPacket(record, passages[record.id] ?? '', seed + record.id.length) + '\n');
    console.log(`${items.length} quizzes, ${records.length} sessions written to ${out}`);
} else if (command === 'third') {
    const a = readJson<ReaderSession[]>(need('a'));
    const b = readJson<ReaderSession[]>(need('b'));
    const split = a.filter(first => {
        const second = b.find(candidate => candidate.id === first.id);
        return !second || needsThirdReader(first, second);
    });
    writeFileSync(join(out, 'third-reader-sessions.json'), JSON.stringify(split.map(session => session.id), null, 2));
    console.log(`third reader: ${split.map(session => session.id).join(', ') || 'none'}`);
} else if (command === 'score') {
    const records = loadRuns(need('runs'));
    const sessionIds = records.map(record => record.id);
    const lists = ['a', 'b', 'c'].flatMap(name => (argument(name) ? [readJson<ReaderSession[]>(argument(name)!)] : []));
    const needed = Number(argument('needed') ?? 10);
    const fastNeeded = Number(argument('fast') ?? 6);

    const gate = gateResult(lists, sessionIds, needed);
    const quizKey = readJson<ReturnType<typeof buildQuizPacket>['key']>(join(out, 'quiz-key.json'));
    const quiz = scoreQuizReader(quizKey, readJson<Record<string, string>>(need('quiz')));
    const fast = records.filter(record => record.stats.firstStepMs !== undefined && record.stats.firstStepMs <= 10_000);

    const lines = [
        `Rule 1 (no quiz marks a wrong choice as right): ${gate.rule1.passed ? 'PASS' : 'FAIL'}; flagged quizzes: ${gate.rule1.flagged.length} ${JSON.stringify(gate.rule1.flagged)}`,
        `Rule 2 (no step gives away the final answer): ${gate.rule2.passed ? 'PASS' : 'FAIL'}; flagged steps: ${gate.rule2.flagged.length} ${JSON.stringify(gate.rule2.flagged)}`,
        `Rule 3 (at least ${needed} of ${sessionIds.length} sessions without a serious fault): ${gate.rule3.passed ? 'PASS' : 'FAIL'}; clean ${gate.rule3.clean}; serious: ${gate.rule3.serious.join(', ') || 'none'}`,
        `Rule 4 (a reader of the quizzes alone gets at most half right): ${quiz.share <= 0.5 ? 'PASS' : 'FAIL'}; ${quiz.right} of ${quiz.total} (${(quiz.share * 100).toFixed(1)}%)`,
        `Rule 5 (step 1 within 10 s in at least ${fastNeeded} of ${sessionIds.length}): ${fast.length >= fastNeeded ? 'PASS' : 'FAIL'}; ${fast.length} of ${sessionIds.length}`,
        '',
        '| session | lang | format | steps | words per explanation | spoken words | requests | redo | stopped | ms to each step |',
        '|---|---|---|---|---|---|---|---|---|---|',
        ...records.map(({ id, lang, format, stats }) => `| ${id} | ${lang} | ${format} | ${stats.steps} | ${stats.explanationWords.join(', ')} | ${stats.spokenWords} | ${stats.requests} | ${stats.redo ? 'yes' : 'no'} | ${stats.stopped ?? '-'} | ${stats.stepMs.join(', ')} |`),
    ];
    writeFileSync(join(out, 'score.txt'), lines.join('\n') + '\n');
    console.log(lines.join('\n'));
    if (!existsSync(join(out, 'score.txt'))) process.exitCode = 1;
} else {
    throw new Error('Commands: packets, third, score.');
}
