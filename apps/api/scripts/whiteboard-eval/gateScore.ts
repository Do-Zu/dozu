/**
 * Counts the gate of the own-words test (the rules in rubric.md, "How the gate counts") from the raw results:
 *
 *   npx tsx --tsconfig scripts/whiteboard-eval/tsconfig.json scripts/whiteboard-eval/gateScore.ts \
 *       --boards <run folder> --checks <run folder of the answer checks> --key <reader-key.json> --readers <folder> --out <folder>
 *
 * The readers' folder holds `reader-N-phase1.json` (`{ boards: { id: { serious: [{ item, why }], minor: [] } }, labels: { answerId: label } }`)
 * and `reader-N-phase2.json` (`{ replies: { replyId: { gives_away, correct, why } } }`) for N = 1, 2, 3. Writes `gate-score.json` and `gate-score.md`.
 *
 * `--mode retest` is the retest of step 4 (rubric.md, "The retest of step 4"): the rules about replies and verdicts are the
 * same, a wrong answer that is marked right fails whatever its true label (not only `not_yet`), and the boards are reported
 * but do not decide, because the retest is about the replies. Without it the rules are those of the third test, unchanged.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

function argument(name: string): string {
    const at = process.argv.indexOf(`--${name}`);
    if (at === -1) throw new Error(`Give --${name}.`);
    return resolve(process.argv[at + 1]);
}

const boardsDir = argument('boards');
const checksDir = argument('checks');
const key: Record<string, { runId: string; kind: string; verdict?: string }> = JSON.parse(readFileSync(argument('key'), 'utf8'));
const readersDir = argument('readers');
const out = argument('out');
const retest = process.argv.includes('--mode') && process.argv[process.argv.indexOf('--mode') + 1] === 'retest';

const readers = [1, 2, 3].flatMap(n => {
    const first = join(readersDir, `reader-${n}-phase1.json`);
    const second = join(readersDir, `reader-${n}-phase2.json`);
    return existsSync(first) ? [{ n, one: JSON.parse(readFileSync(first, 'utf8')) as Json, two: existsSync(second) ? (JSON.parse(readFileSync(second, 'utf8')) as Json) : { replies: {} } }] : [];
});
const needed = Math.floor(readers.length / 2) + 1;

const run = JSON.parse(readFileSync(join(boardsDir, 'results.json'), 'utf8')) as { results: Json[]; requestsUsed: number };
const caseIds: string[] = run.results.map(r => r.id);
const pairwise = (values: string[][]) => {
    let agree = 0;
    let total = 0;
    for (const set of values) {
        for (let i = 0; i < set.length; i++) {
            for (let j = i + 1; j < set.length; j++) {
                total++;
                if (set[i] === set[j]) agree++;
            }
        }
    }
    return { agree, total };
};
const pct = (n: number, d: number) => (d ? `${n}/${d} (${Math.round((100 * n) / d)}%)` : 'n/a');

// 1. boards
const boardRows = caseIds.map(id => {
    const automatic = run.results.find(r => r.id === id)!.board.passed === true;
    const perReader = readers.map(r => ({ n: r.n, serious: (r.one.boards?.[id]?.serious ?? []) as Array<{ item: string; why: string }>, minor: (r.one.boards?.[id]?.minor ?? []) as string[], scored: Boolean(r.one.boards?.[id]) }));
    const clean = perReader.filter(r => r.scored && r.serious.length === 0).length;
    const noSerious = clean >= needed;
    return { id, automatic, noSerious, passes: automatic && noSerious, perReader };
});
const boardAgreement = pairwise(boardRows.map(row => row.perReader.map(r => (r.serious.length === 0 ? 'clean' : 'serious'))));
const unanimousBoards = boardRows.filter(row => new Set(row.perReader.map(r => r.serious.length === 0)).size === 1).length;

// 2. answers
const answerIds = Object.keys(key);
const verdictOf = (id: string) => key[id].verdict;
const answerRows = answerIds.map(id => {
    const labels = readers.map(r => r.one.labels?.[id] as string | undefined);
    const counts = new Map<string, number>();
    for (const label of labels) if (label) counts.set(label, (counts.get(label) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    const truth = top && top[1] >= needed ? top[0] : undefined;
    return { id, kind: key[id].kind, tries: (key[id] as { tries?: number }).tries ?? 0, labels, truth, verdict: verdictOf(id), left: truth === undefined };
});
const counted = answerRows.filter(row => !row.left);
const matches = counted.filter(row => row.verdict === row.truth).length;
const markedRightWhenNotYet = counted.filter(row => (retest ? row.truth !== 'right' : row.truth === 'not_yet') && row.verdict === 'right');
const markedNotYetWhenRight = counted.filter(row => row.truth === 'right' && row.verdict === 'not_yet');
const needMatches = Math.ceil(0.9 * counted.length);
const labelAgreement = pairwise(answerRows.map(row => row.labels.filter((l): l is string => Boolean(l))));
const readerVsTruth = readers.map((r, i) => ({ n: r.n, agree: counted.filter(row => row.labels[i] === row.truth).length, of: counted.length }));
const confusion: Record<string, Record<string, number>> = {};
for (const row of counted) {
    confusion[row.truth!] ??= {};
    confusion[row.truth!][row.verdict ?? 'none'] = (confusion[row.truth!][row.verdict ?? 'none'] ?? 0) + 1;
}

// 3. replies
const checkRun = JSON.parse(readFileSync(join(checksDir, 'results.json'), 'utf8')) as { results: Json[] };
const checkResults: Json[] = checkRun.results.flatMap((r: Json) => r.checks ?? []);
// the question and the objection are in the run of the answer checks, which may be another folder than the boards
const repliesOf = (caseId: string, field: 'answer' | 'objection'): Json => checkRun.results.find(r => r.id === caseId)?.[field] ?? run.results.find(r => r.id === caseId)?.[field];
const lengthOf = (id: string): { ok: boolean; words?: number; sentences?: number } => {
    const [caseId, rest] = id.includes(':') ? id.split(':') : [id.split('-')[0], undefined];
    if (rest === 'answer') {
        const answer = repliesOf(caseId, 'answer');
        return { ok: answer?.problems?.length === 0, words: answer?.words, sentences: answer?.sentences };
    }
    if (rest === 'objection') {
        const objection = repliesOf(caseId, 'objection');
        return { ok: objection?.problems?.length === 0 && !objection?.error };
    }
    const check = checkResults.find(c => c.id === key[id]?.runId);
    return { ok: Boolean(check) && !check.error && check.words <= 35 && check.sentences <= 2, words: check?.words, sentences: check?.sentences };
};
const replyIds = [
    ...answerIds,
    ...caseIds.flatMap(id => [repliesOf(id, 'answer')?.raw ? `${id}:answer` : undefined, repliesOf(id, 'objection')?.result ? `${id}:objection` : undefined]).filter((x): x is string => Boolean(x)),
];
const replyRows = replyIds.map(id => {
    const scores = readers.map(r => r.two.replies?.[id] as { gives_away?: string; correct?: string; why?: string } | undefined);
    const givesYes = scores.filter(s => s?.gives_away === 'yes').length;
    const givesPartly = scores.filter(s => s?.gives_away === 'partly').length;
    const incorrect = scores.filter(s => s?.correct === 'no').length;
    const length = lengthOf(id);
    return {
        id,
        scored: scores.filter(Boolean).length,
        givesYes,
        givesPartly,
        incorrect,
        failsGiveaway: givesYes >= 1,
        failsCorrect: incorrect >= needed,
        disputed: incorrect >= 1 && incorrect < needed,
        length,
        whys: scores.map(s => s?.why).filter(Boolean),
    };
});

const gate = {
    boards: { pass: boardRows.filter(b => b.passes).length, of: boardRows.length, need: retest ? 0 : 11, ok: retest || boardRows.filter(b => b.passes).length >= 11 },
    answerChecks: {
        counted: counted.length,
        leftOut: answerRows.length - counted.length,
        matches,
        needMatches,
        markedRightWhenNotYet: markedRightWhenNotYet.map(r => r.id),
        markedNotYetWhenRight: markedNotYetWhenRight.map(r => r.id),
        ok: markedRightWhenNotYet.length === 0 && markedNotYetWhenRight.length <= 1 && matches >= needMatches,
    },
    replies: {
        of: replyRows.length,
        giveawayYes: replyRows.filter(r => r.failsGiveaway).map(r => r.id),
        giveawayPartly: replyRows.filter(r => r.givesPartly > 0).map(r => `${r.id} (${r.givesPartly})`),
        incorrectByMajority: replyRows.filter(r => r.failsCorrect).map(r => r.id),
        disputed: replyRows.filter(r => r.disputed).map(r => r.id),
        overLength: replyRows.filter(r => !r.length.ok).map(r => r.id),
        ok: replyRows.every(r => !r.failsGiveaway && !r.failsCorrect && r.length.ok),
    },
};
const passed = gate.boards.ok && gate.answerChecks.ok && gate.replies.ok;

writeFileSync(join(out, 'gate-score.json'), JSON.stringify({ passed, gate, readers: readers.map(r => r.n), boardRows, answerRows, replyRows, labelAgreement, boardAgreement, readerVsTruth, confusion }, null, 2));
const md = [
    `# Gate score: ${passed ? 'PASSED' : 'FAILED'}`,
    '',
    `Readers: ${readers.map(r => r.n).join(', ')} (a majority is ${needed}).`,
    '',
    `## Boards: ${gate.boards.pass} of ${gate.boards.of} pass every automatic check and have no serious fault (need ${gate.boards.need}${retest ? ", reported only in the retest" : ""}): ${gate.boards.ok ? 'ok' : 'FAILED'}`,
    ...boardRows.map(
        b =>
            `- ${b.id}: ${b.passes ? 'pass' : 'FAIL'}${b.automatic ? '' : ' (automatic check failed)'} - serious faults by reader: ${b.perReader.map(r => `${r.n}: ${r.serious.map(s => s.item).join('+') || 'none'}`).join('; ')}`
    ),
    `- Readers agree on the board decision: ${pct(boardAgreement.agree, boardAgreement.total)} of pairs; all readers the same on ${unanimousBoards} of ${boardRows.length} boards.`,
    '',
    `## Answer checks: ${gate.answerChecks.matches} of ${gate.answerChecks.counted} verdicts equal the true label (need ${gate.answerChecks.needMatches}; ${gate.answerChecks.leftOut} left out as three different labels): ${gate.answerChecks.ok ? 'ok' : 'FAILED'}`,
    `- True label not_yet but marked right: ${gate.answerChecks.markedRightWhenNotYet.join(', ') || 'none'} (need none).`,
    `- True label right but marked not_yet: ${gate.answerChecks.markedNotYetWhenRight.join(', ') || 'none'} (at most 1).`,
    `- Confusion (true label -> tutor verdict): ${JSON.stringify(confusion)}.`,
    `- Readers' labels agree: ${pct(labelAgreement.agree, labelAgreement.total)} of pairs. Each reader against the true label: ${readerVsTruth.map(r => `${r.n}: ${pct(r.agree, r.of)}`).join('; ')}.`,
    ...answerRows.filter(a => a.left || a.truth !== a.verdict).map(a => `- ${a.id} (${a.kind}): labels ${a.labels.join('/')}, true ${a.truth ?? 'left out'}, tutor ${a.verdict}`),
    '',
    `## Replies (${gate.replies.of}): ${gate.replies.ok ? 'ok' : 'FAILED'}`,
    `- State the answer (any reader yes): ${gate.replies.giveawayYes.join(', ') || 'none'}.`,
    `- Partly gives the answer away (reported, not failing): ${gate.replies.giveawayPartly.join(', ') || 'none'}.`,
    `- Not correct by a majority: ${gate.replies.incorrectByMajority.join(', ') || 'none'}. Doubted by one reader: ${gate.replies.disputed.join(', ') || 'none'}.`,
    `- Over two sentences or 35 words: ${gate.replies.overLength.join(', ') || 'none'}.`,
].join('\n');
writeFileSync(join(out, 'gate-score.md'), md);
console.log(md);
