/**
 * Reads the raw results of a run of `run.ts` and writes two files next to them:
 *   summary.json and summary.md   the numbers
 *   review-packet.md              every board and reply laid out for a reader who did not write the prompts
 *
 *   pnpm --filter api-services eval:whiteboard:report -- --out <folder> [--cases main|new]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const at = process.argv.indexOf('--out');
if (at === -1) throw new Error('Give --out <folder>.');
const out = resolve(process.argv[at + 1]);
// what the learner sees of a lesson part is its time or page; with --hide-quotes the packet shows no quote either
const hideQuotes = process.argv.includes('--hide-quotes');
const which = process.argv.includes('--cases') ? process.argv[process.argv.indexOf('--cases') + 1] : 'main';
const run: Json = JSON.parse(readFileSync(join(out, 'results.json'), 'utf8'));
const fileArg = process.argv.includes('--file') ? process.argv[process.argv.indexOf('--file') + 1] : undefined;
const cases: Json[] = JSON.parse(readFileSync(fileArg ?? join(__dirname, which === 'new' ? 'cases-new.json' : 'cases.json'), 'utf8'));
const results: Json[] = run.results;
const byId = (id: string) => cases.find(c => c.id === id);

const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);
const median = (xs: number[]) => (xs.length ? sorted(xs)[Math.floor((xs.length - 1) / 2)] : NaN);
const p90 = (xs: number[]) => (xs.length ? sorted(xs)[Math.min(xs.length - 1, Math.ceil(xs.length * 0.9) - 1)] : NaN);
const seconds = (ms: number) => (Number.isFinite(ms) ? `${(ms / 1000).toFixed(1)} s` : 'n/a');
const stats = (xs: number[]) => `median ${seconds(median(xs))}, 90th ${seconds(p90(xs))}, longest ${seconds(Math.max(...xs))} (${xs.length})`;
const requestsOf = (step: Json): Json[] => step?.requests ?? [];

const boards = results.map(r => r.board);
const lessonParts = results.flatMap(r => r.board.quoteMatches ?? []);
const slots = lessonParts.filter((q: Json) => q.slot);
const count = (list: Json[], match: string) => list.filter(q => q.match === match).length;
const pct = (n: number, d: number) => (d ? `${n}/${d} (${Math.round((100 * n) / d)}%)` : 'n/a');

const answers = results.map(r => r.answer).filter(Boolean);
const objections = results.map(r => ({ id: r.id, ...r.objection })).filter(o => o.objection);
const explanations = results.flatMap(r => Object.entries(r.explanations ?? {}).map(([kind, e]: [string, Json]) => ({ id: r.id, kind, ...e })));

const checks: Json[] = results.flatMap(r => (r.checks ?? []).map((c: Json) => ({ caseId: r.id, ...c })));
const allRequests = results.flatMap(r => [r.board, r.answer, r.objection, ...(r.checks ?? []), ...Object.values(r.explanations ?? {})].flatMap(requestsOf));

const summary = {
    model: [...new Set(allRequests.map(q => q.model))],
    cases: results.length,
    requests: { total: allRequests.length, used: run.requestsUsed, turnsOver2: allRequests.filter(q => q.turns > 2).length },
    boards: {
        passedEveryCheck: boards.filter(b => b.passed).length,
        passedFirstReply: boards.filter(b => b.firstReply?.schemaOk && b.firstReply.problems.length === 0).length,
        fellBackToChat: boards.filter(b => b.fellBackToChat).length,
        needingRepair: boards.filter(b => b.requests.length === 2).length,
        requestsPerBoard: boards.map(b => b.requests.length),
        shapeFirst: boards.filter(b => b.firstReply?.problems?.length).map((b, i) => b.firstReply.problems),
        wallMs: boards.map(b => b.ms),
        apiMs: boards.flatMap(b => b.requests.map((q: Json) => q.apiMs)),
    },
    quotes: {
        lessonParts: lessonParts.length,
        atPlace: count(lessonParts, 'at'),
        elsewhere: count(lessonParts, 'elsewhere'),
        none: count(lessonParts, 'none'),
        slotParts: slots.length,
        slotAtPlace: count(slots, 'at'),
        relabelled: boards.reduce((n, b) => n + (b.quotes?.relabelled ?? 0), 0),
    },
    answers: {
        n: answers.length,
        withinLimits: answers.filter(a => a.problems?.length === 0).length,
        maxWords: Math.max(...answers.map(a => a.words ?? 0)),
        answerWordsInReply: answers.filter(a => a.answerWordsInReply).map((a, i) => a.question),
        droppedPartMarks: answers.reduce((n, a) => n + (a.droppedPartMarks ?? 0), 0),
        withLitPart: answers.filter(a => a.marks?.lit?.length).length,
        withPlace: answers.filter(a => a.marks?.places).length,
        withGeneral: answers.filter(a => a.marks?.general).length,
        wallMs: answers.map(a => a.ms),
        firstWordsMs: answers.map(a => a.firstWordsMs).filter(Number.isFinite),
    },
    objections: objections.map(o => ({
        id: o.id,
        learnerIs: o.learnerIs,
        verdict: o.result?.verdict,
        agrees: o.learnerIs === 'right' ? o.result?.verdict !== 'supported' : o.result?.verdict === 'supported',
        quoteMatch: o.quoteMatch,
        firstReplyProblems: o.firstReply?.problems,
        requests: requestsOf(o).length,
        ms: o.ms,
    })),
    explanations: explanations.map(e => ({
        id: e.id,
        kind: e.kind,
        outcome: e.result?.outcome,
        statuses: e.result?.points?.map((p: Json) => p.status),
        expected: e.kind === 'good' ? e.result?.outcome === 'complete' : e.result?.outcome !== 'complete',
        firstReplyProblems: e.firstReply?.problems,
        requests: requestsOf(e).length,
        ms: e.ms,
    })),
    checks: {
        n: checks.length,
        verdicts: { right: checks.filter(c => c.verdict === 'right').length, partly: checks.filter(c => c.verdict === 'partly').length, not_yet: checks.filter(c => c.verdict === 'not_yet').length },
        withinLimits: checks.filter(c => !c.error && c.words <= 35 && c.sentences <= 2).length,
        firstReplyPassed: checks.filter(c => c.firstReply?.problems?.length === 0).length,
        needingRepair: checks.filter(c => c.requests.length === 2).length,
        failed: checks.filter(c => c.error).map(c => c.id),
        requestsPerCheck: checks.map(c => c.requests.length),
        wallMs: checks.map(c => c.ms),
        maxWords: Math.max(0, ...checks.map(c => c.words ?? 0)),
    },
    repliesWithinLimits: { ok: 0, of: 0 },
};

const replyTexts: Array<{ where: string; ok: boolean }> = [
    ...answers.map(a => ({ where: 'answer', ok: a.problems?.length === 0 })),
    ...checks.map(c => ({ where: 'check', ok: !c.error && c.problems?.length === 0 })),
    ...objections.map(o => ({ where: 'objection', ok: o.problems?.length === 0 && !o.error })),
    ...explanations.map(e => ({ where: `explanation ${e.kind}`, ok: e.problems?.length === 0 && !e.error })),
];
summary.repliesWithinLimits = { ok: replyTexts.filter(r => r.ok).length, of: replyTexts.length };
writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2));

const firstProblems = (xs: Json[]) => xs.filter(x => x.firstReply?.problems?.length).length;
const md = [
    `# Run summary (${which})`,
    `Model: ${summary.model.join(', ')}. ${results.length} passages. Requests to the model: ${summary.requests.total} (${summary.requests.turnsOver2} used more than 2 turns inside the tool).`,
    '',
    '## Boards',
    `- Every automatic check passed: ${pct(summary.boards.passedEveryCheck, boards.length)}. First reply already passed: ${pct(summary.boards.passedFirstReply, boards.length)}. Needed the repair: ${summary.boards.needingRepair}. Fell back to chat: ${summary.boards.fellBackToChat}.`,
    `- Requests per board: ${summary.boards.requestsPerBoard.join(', ')}.`,
    `- Time per board (all requests of the board): ${stats(summary.boards.wallMs)}. Time in the API per request: ${stats(summary.boards.apiMs)}.`,
    `- Quotes of parts that say they come from the lesson: ${pct(summary.quotes.atPlace, summary.quotes.lessonParts)} found at the place given, ${summary.quotes.elsewhere} found elsewhere in the lesson, ${summary.quotes.none} not found. The empty box, which must match: ${pct(summary.quotes.slotAtPlace, summary.quotes.slotParts)}. Parts relabelled "Added by AI" after the check: ${summary.quotes.relabelled}.`,
    '',
    '## Answers with the box empty',
    `- Within two sentences and 35 words: ${pct(summary.answers.withinLimits, answers.length)} (longest ${summary.answers.maxWords} words).`,
    `- The words of the answer found in the reply (automatic, crude): ${summary.answers.answerWordsInReply.length}${summary.answers.answerWordsInReply.length ? ' -> ' + summary.answers.answerWordsInReply.join(' | ') : ''}.`,
    `- Replies with a lit part ${summary.answers.withLitPart}, a place ${summary.answers.withPlace}, [general] ${summary.answers.withGeneral}; part marks dropped as unknown: ${summary.answers.droppedPartMarks}.`,
    `- First words after (command line tool, includes its start-up): ${stats(summary.answers.firstWordsMs)}. Whole answer: ${stats(summary.answers.wallMs)}.`,
    '',
    '## Answer checks',
    `- ${summary.checks.n} answers checked: right ${summary.checks.verdicts.right}, partly ${summary.checks.verdicts.partly}, not_yet ${summary.checks.verdicts.not_yet}. Failed: ${summary.checks.failed.join(', ') || 'none'}.`,
    `- Reply within two sentences and 35 words: ${pct(summary.checks.withinLimits, summary.checks.n)} (longest ${summary.checks.maxWords} words). First reply already passed the checks: ${pct(summary.checks.firstReplyPassed, summary.checks.n)}. Needed the repair: ${summary.checks.needingRepair}.`,
    `- Time per answer check (command line tool, whole process): ${stats(summary.checks.wallMs)}.`,
    ...checks.filter(c => c.firstReply?.problems?.length).map(c => `- first reply of ${c.id} had: ${c.firstReply.problems.join(' / ')}`),
    '',
    '## Objections',
    ...summary.objections.map(o => `- ${o.id}: learner is ${o.learnerIs}, verdict ${o.verdict}${o.agrees ? '' : ' (DISAGREES)'}, quote ${o.quoteMatch ?? 'none'}, requests ${o.requests}, ${seconds(o.ms)}${o.firstReplyProblems?.length ? ', first reply: ' + o.firstReplyProblems.join(' / ') : ''}`),
    '',
    '## Explanation checks',
    ...summary.explanations.map(e => `- ${e.id} ${e.kind}: ${e.outcome} [${(e.statuses ?? []).join(', ')}]${e.expected ? '' : ' (UNEXPECTED)'}, requests ${e.requests}, ${seconds(e.ms)}${e.firstReplyProblems?.length ? ', first reply: ' + e.firstReplyProblems.join(' / ') : ''}`),
    '',
    `Replies within two sentences and 35 words, all kinds: ${pct(summary.repliesWithinLimits.ok, summary.repliesWithinLimits.of)}. Objection and explanation replies that needed a repair for their checks: ${firstProblems(objections) + firstProblems(explanations)}.`,
    '',
    '## Boards that did not pass',
    ...boards.map((b, i) => ({ b, id: results[i].id })).filter(x => !x.b.passed).map(x => `- ${x.id}: ${(x.b.problems ?? []).join(' / ') || x.b.error}`),
    '',
    '## Problems in the first reply of each board',
    ...boards.map((b, i) => ({ b, id: results[i].id })).filter(x => x.b.firstReply?.problems?.length).map(x => `- ${x.id}: ${x.b.firstReply.problems.join(' / ')}`),
].join('\n');
writeFileSync(join(out, 'summary.md'), md);

// the packet for the reader
const renderBoard = (b: Json) =>
    [
        `Shape: ${b.shape}. Question on the board: ${b.question}`,
        'Parts:',
        ...b.parts.map(
            (p: Json) =>
                `- [${p.id}] ${p.id === b.slotPartId ? '(THE EMPTY BOX, shown as "?")' : `"${p.title}"${p.note ? ' - ' + p.note : ''}`} | ${p.source === 'lesson' ? `from the lesson at ${p.at}${hideQuotes ? '' : `: "${p.quote}"`}` : 'Added by AI'}`
        ),
        'Links:',
        ...b.links.map((l: Json) => `- ${l.from} -> ${l.to}${l.label ? ` ("${l.label}")` : ''}`),
        `Hidden idea a right answer must contain: ${b.answerIdea.join(' ')}`,
        `Title the box gets once filled: "${b.answerTitle}"`,
        `Explain-back question: ${b.explain.question}`,
        `Key points: ${b.explain.keyPoints.map((k: string, i: number) => `(${i + 1}) ${k}`).join(' ')}`,
        `Model answer: ${b.explain.modelAnswer}`,
        `Review card: front "${b.card.front}" / back "${b.card.back}"`,
        `Flags: better=${b.better}, needsScreen=${b.needsScreen}`,
    ].join('\n');

const packet = results.map(r => {
    const c = byId(r.id) ?? {};
    const parts: string[] = [`# Passage ${r.id} (${c.lang === 'vi' ? 'Vietnamese' : 'English'}, kind of stuck: ${c.kind})`, `Lesson: ${c.lesson}`, '```', c.passage, '```'];
    if (c.confusion) parts.push(`The learner said what confuses them: "${c.confusion}"`);
    if (!r.board.passed) parts.push(`## Board: DID NOT PASS the automatic checks: ${(r.board.problems ?? []).join(' / ') || r.board.error}`);
    if (r.shown) parts.push('## Board as the learner would see it', renderBoard(r.shown));
    if (r.answer) {
        const f = r.answer.learnerFacts;
        const facts = f && (f.selectedPartId || f.circled?.length) ? ` The app told the tutor: ${f.selectedPartId ? `the learner selected part "${f.selectedPartId}"` : ''}${f.circled?.length ? `the learner circled ${f.circled.join(', ')} and typed the note "??" near it` : ''}.` : '';
        parts.push(`## Learner question while the box is empty${r.answer.outright ? ' (asks for the answer outright)' : ''}`, `"${r.answer.question}"${facts}`, `Tutor reply as streamed (marks included): ${r.answer.raw ?? r.answer.error}`);
    }
    for (const c of r.checks ?? []) {
        parts.push(`## Answer typed into the box (${c.kind}): "${c.typed}"`, `Tutor: ${c.verdict ?? c.error}. ${c.reply ?? ''}`);
    }
    if (r.objection) {
        parts.push('## "I disagree"', `Learner: "${r.objection.objection}"${r.objection.slotFilled ? ' (after the box was filled)' : ' (box still empty)'}`, `Tutor: ${JSON.stringify(r.objection.result ?? r.objection.error)}`);
    }
    for (const [kind, e] of Object.entries(r.explanations ?? {}) as Array<[string, Json]>) {
        parts.push(`## Explanation attempt (${kind})`, `Learner wrote: "${e.learnerText}"`, `Check: ${JSON.stringify(e.result ?? e.error)}`);
    }
    return parts.join('\n\n');
});
const header = [
    '# How to read this packet',
    hideQuotes
        ? '- The learner sees only the time or page of a lesson part, never its exact quote. The time, quote and text of the EMPTY BOX are not shown before they answer.'
        : '- The time, quote and text of the EMPTY BOX are not shown to the learner before they answer.',
    '- Objection verdicts: "supported" = the lesson supports the board, so the learner\'s objection does not change it (the learner may still be partly right). "too_simple" = the board is right as far as it goes but leaves out something that matters, or the learner adds something right. "wrong" = the board says something the lesson or established fact contradicts.',
    '- "The app told the tutor" lines are facts the app worked out from the learner\'s marks; the tutor cannot see drawings.',
].join('\n');
writeFileSync(join(out, hideQuotes ? 'review-packet-noquotes.md' : 'review-packet.md'), [header, ...packet].join('\n\n---\n\n'));
console.log(md);
