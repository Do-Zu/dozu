/**
 * Step 1 of the whiteboard (docs/lesson-whiteboard.md, "Build order"): makes boards, answers, objections and
 * explanation checks for made-up passages with the production formats, prompts and checks, and records what happened.
 * A development tool: the app never imports it and the normal tests never run it. Each request goes through the
 * `claude` command line tool, which costs the signed-in developer's Claude allowance.
 *
 *   pnpm --filter api-services eval:whiteboard -- --out <folder> [--cases main|new] [--only id,id] [--limit 80]
 *
 * --out      where raw outputs go. Keep it outside the repository.
 * --cases    `main` is the 12 passages, `new` the passages the prompts were not tuned on.
 * --file     a JSON file of passages in the same shape, instead of --cases.
 * --stages   which parts to run, from `board,answer,objection,check,explain` (default: board, answer, objection and check).
 *             Without `board`, the boards come from the run folder given with --from.
 * --from     a run folder whose boards are used when the stages do not include `board`.
 * --answers  a JSON file `{ "<passage id>": [{ "kind": "...", "text": "..." }] }` of the answers the learner types; `check` checks each.
 * --limit    stops before the run would start more requests than this.
 * The ledger of requests (time, tokens, thinking) goes to `ledger.jsonl` next to the --out folder.
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createLlmClient } from '@/ai/llmClient';
import { extractJson } from '@/ai/structured';
import { StructuredOutputError } from '@/ai/errors';
import { answerCheckSchema, boardSchema, explanationSchema, objectionSchema, type WhiteboardBoard } from '@/ai/schemas';
import type { LessonUnit } from '@/services/chat/lessonSource';
import { boardCheck, findQuote, normalizeForQuote, verifyBoard, type BoardLanguage } from '@/services/whiteboard/boardChecks';
import { createAnswerParser, answerText, litPartIds, type AnswerPart } from '@/services/whiteboard/answerMarks';
import { checkAnswerCheck, checkExplanation, checkObjection, replyProblems, countWords, countSentences, prepareLearnerAnswer, stripMarks } from '@/services/whiteboard/replyChecks';
import {
    ANSWER_CHECK_SYSTEM_PROMPT,
    ANSWER_SYSTEM_PROMPT,
    BOARD_SYSTEM_PROMPT,
    EXPLANATION_SYSTEM_PROMPT,
    OBJECTION_SYSTEM_PROMPT,
    answerCheckPrompt,
    answerPrompt,
    boardPrompt,
    explanationPrompt,
    objectionPrompt,
    type LearnerFacts,
    type PromptBoard,
} from '@/services/whiteboard/whiteboard.prompt';
import { BudgetExceededError, budget, createClaudeCliModel, type CliRequest } from './claudeCli';

interface Case {
    id: string;
    subject: string;
    lang: BoardLanguage;
    kind: string;
    /** `pdf` when the lines are labelled with pages (`[p. 4] text`); default `video` (`[12:24] text`). */
    format?: 'video' | 'pdf';
    lesson: string;
    passage: string;
    confusion?: string;
    question: { text: string; outright: boolean; facts: 'none' | 'selected' | 'circled' };
    objection?: { text: string; learnerIs: 'right' | 'wrong'; slotFilled: boolean };
    /** What the weak explanation leaves out or mixes up. */
    weakMissing: string;
}

function argument(name: string): string | undefined {
    const at = process.argv.indexOf(`--${name}`);
    return at === -1 ? undefined : process.argv[at + 1];
}

const here = __dirname;
const outArg = argument('out');
if (!outArg) throw new Error('Give --out <folder>, outside the repository.');
const out = resolve(outArg);
mkdirSync(join(out, 'cases'), { recursive: true });

const which = argument('cases') ?? 'main';
const only = argument('only')?.split(',');
const concurrency = Number(argument('concurrency') ?? 3);
const stages = new Set((argument('stages') ?? 'board,answer,objection,check').split(','));
const fromDir = argument('from') ? resolve(argument('from')!) : undefined;
if (!stages.has('board') && !fromDir) throw new Error('Without the board stage, give --from <run folder with the boards>.');
const learnerAnswers: Record<string, Array<{ kind: string; text: string; previous?: string[] }>> = argument('answers')
    ? JSON.parse(readFileSync(resolve(argument('answers')!), 'utf8'))
    : {};
const file = argument('file') ? resolve(argument('file')!) : join(here, which === 'new' ? 'cases-new.json' : 'cases.json');
const cases = (JSON.parse(readFileSync(file, 'utf8')) as Case[]).filter(
    c => !only || only.includes(c.id)
);

budget.limit = Number(argument('limit') ?? 200);
budget.ledger = join(out, '..', 'ledger.jsonl');

// An empty folder, so the tool finds no CLAUDE.md, settings or project.
const cwd = mkdtempSync(join(tmpdir(), 'whiteboard-eval-'));

const unitsOf = (passage: string): LessonUnit[] =>
    passage.split('\n').flatMap((line): LessonUnit[] => {
        const pdf = /^\[p\.\s*(\d+)\]\s*(.*)$/.exec(line);
        if (pdf) return [{ page: Number(pdf[1]), text: pdf[2] }];
        const match = /^\[(?:(\d+):)?(\d+):(\d{2})\]\s*(.*)$/.exec(line);
        return match ? [{ start: Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]), text: match[4] }] : [];
    });

interface Step {
    requests: CliRequest[];
    /** Time of the whole step, retries included. */
    ms: number;
}

/** A client whose requests are all recorded in `step`. A new one per step, so each step counts its own requests. */
function client(tag: string, step: Step) {
    const model = createClaudeCliModel({ cwd, tag, onRequest: request => step.requests.push(request) });
    return createLlmClient({
        maxRetries: 0, // a Provider may bill every request, so none is repeated on its own
        resolver: {
            listModels: async () => [],
            resolve: async () => ({ model, capabilities: { structured: 'schema' }, selection: { connectionId: 'claude-cli', modelId: 'sonnet' } }),
        },
    });
}

const newStep = (): Step => ({ requests: [], ms: 0 });

function promptBoardOf(board: WhiteboardBoard): PromptBoard {
    return {
        question: board.question,
        parts: board.parts.map(({ id, title, note, source, at }) => ({ id, title, note, source, at })),
        links: board.links.map(({ from, to, label }) => ({ from, to, label })),
        slotPartId: board.slotPartId,
        answerIdea: board.answerIdea,
        answerTitle: board.answerTitle,
        explain: board.explain,
    };
}

/** What the answer check knows beyond the learner's text: the hidden idea, and the words the board shows (the learner knows those). */
function checkContext(board: PromptBoard, learnerText: string, tries: number) {
    const visibleText = [
        board.question,
        ...board.parts.filter(part => part.id !== board.slotPartId).map(part => `${part.title} ${part.note}`),
        ...board.links.map(link => link.label),
    ].join(' ');
    const slotAt = board.parts.find(part => part.id === board.slotPartId)?.at;
    return { answerTitle: board.answerTitle, learnerText, answerIdea: board.answerIdea, visibleText, slotAt, tries };
}

function factsFor(c: Case, board: WhiteboardBoard): LearnerFacts {
    const part = board.parts.find(p => p.id !== board.slotPartId)!;
    if (c.question.facts === 'selected') return { selectedPartId: part.id, circled: [], linked: [], notes: [] };
    if (c.question.facts === 'circled') return { circled: [part.id], linked: [], notes: [{ text: '??', near: part.id }] };
    return { circled: [], linked: [], notes: [] };
}

const errorText = (error: unknown) => String((error as Error)?.message ?? error).slice(0, 300);

async function timed<T>(step: Step, work: () => Promise<T>): Promise<T> {
    const started = Date.now();
    try {
        return await work();
    } finally {
        step.ms = Date.now() - started;
    }
}

const requestsOf = (step: Step) => step.requests.map(({ text, ...rest }) => ({ ...rest, chars: text.length }));

async function runCase(c: Case) {
    const units = unitsOf(c.passage);
    const record: Record<string, unknown> = { id: c.id, lang: c.lang, kind: c.kind };

    // 1. the board
    const boardStep = newStep();
    let board: WhiteboardBoard | undefined;
    const boardRecord: Record<string, unknown> = {};
    try {
        if (!stages.has('board')) {
            const previous = JSON.parse(readFileSync(join(fromDir!, 'cases', `${c.id}.json`), 'utf8'));
            board = previous.shown as WhiteboardBoard;
            Object.assign(boardRecord, { passed: previous.board.passed, board: previous.board.board, shown: board, reusedFrom: fromDir });
        } else {
            const result = await timed(boardStep, () =>
                client(`${c.id}:board`, boardStep).generate('WHITEBOARD_BOARD', boardPrompt({ title: c.lesson, kind: c.kind, language: c.lang, excerpts: c.passage, confusion: c.confusion }), {
                    system: BOARD_SYSTEM_PROMPT,
                    check: data => boardCheck({ units, language: c.lang })(data as WhiteboardBoard),
                })
            );
            const verdict = verifyBoard(result.data as WhiteboardBoard, { units, language: c.lang });
            board = verdict.board;
            Object.assign(boardRecord, { passed: verdict.problems.length === 0, problems: verdict.problems, quotes: verdict.quotes, board: result.data, shown: verdict.board });
        }
    } catch (error) {
        const failed = error instanceof StructuredOutputError;
        Object.assign(boardRecord, { passed: false, fellBackToChat: failed, error: errorText(error), problems: failed ? error.issues : [], raw: failed ? error.rawText : undefined });
        if (error instanceof BudgetExceededError) throw error;
    }
    // the first reply, before any repair: did the prompt alone get it right?
    const first = boardStep.requests[0];
    if (first) {
        let parsed: unknown;
        try {
            parsed = JSON.parse(first.text);
        } catch {
            parsed = undefined;
        }
        const schema = boardSchema.safeParse(parsed);
        boardRecord.firstReply = schema.success
            ? { schemaOk: true, problems: verifyBoard(schema.data, { units, language: c.lang }).problems }
            : { schemaOk: false, problems: schema.error.issues.slice(0, 5).map(i => `${i.path.join('.')}: ${i.message}`) };
    }
    Object.assign(boardRecord, { ms: boardStep.ms, requests: requestsOf(boardStep) });
    record.board = boardRecord;
    if (!board) return record;
    if (!stages.has('answer') && !stages.has('objection') && !stages.has('check')) {
        record.shown = board;
        return record;
    }

    // quote matches over every part that says it comes from the lesson, as the board first gave it
    const given = (boardRecord.board as WhiteboardBoard).parts.filter(part => part.source === 'lesson');
    boardRecord.quoteMatches = given.map(part => ({ id: part.id, slot: part.id === board!.slotPartId, match: findQuote(part.quote, part.at, units) }));

    const promptBoard = promptBoardOf(board);
    const shownBoard = board;

    // 2. one question while the box is empty
    if (stages.has('answer')) {
    const answerStep = newStep();
    const answerRecord: Record<string, unknown> = { question: c.question.text, outright: c.question.outright };
    try {
        answerRecord.learnerFacts = factsFor(c, shownBoard);
        const parser = createAnswerParser({ kind: c.format ?? 'video', partIds: board.parts.map(p => p.id) });
        const parts: AnswerPart[] = [];
        let raw = '';
        await timed(answerStep, async () => {
            const stream = client(`${c.id}:answer`, answerStep).stream(
                'WHITEBOARD_ANSWER',
                answerPrompt({ title: c.lesson, kind: c.format ?? 'video', excerpts: c.passage, board: promptBoard, slotFilled: false, learner: factsFor(c, shownBoard), history: [], question: c.question.text }),
                { system: ANSWER_SYSTEM_PROMPT }
            );
            for await (const delta of stream) {
                raw += delta;
                parts.push(...parser.push(delta));
            }
            parts.push(...parser.end());
        });
        const text = answerText(parts).replace(/\s+/g, ' ').trim();
        const litIds = litPartIds(parts);
        const answerNeedles = [promptBoard.answerTitle].map(normalizeForQuote).filter(n => n.length >= 4);
        Object.assign(answerRecord, {
            raw,
            text,
            marks: { offers: parts.filter(p => (p as { type: string }).type === 'offer').length, lit: litIds, places: parts.filter(p => p.type === 'time' || p.type === 'page').length, general: parts.filter(p => p.type === 'general').length },
            droppedPartMarks: (raw.match(/\[#[^\]]*\]/g) ?? []).length - parts.filter(p => p.type === 'light').length,
            sentences: countSentences(text),
            words: countWords(text),
            problems: replyProblems(text),
            // the words of the answer appear in the reply: a crude giveaway test, the reviewer reads the rest
            answerWordsInReply: answerNeedles.some(needle => normalizeForQuote(text).includes(needle)),
        });
    } catch (error) {
        answerRecord.error = errorText(error);
        if (error instanceof BudgetExceededError) throw error;
    }
    Object.assign(answerRecord, { ms: answerStep.ms, firstWordsMs: answerStep.requests[0]?.firstWordsMs, requests: requestsOf(answerStep) });
    record.answer = answerRecord;
    }

    // 3. one objection
    if (stages.has('objection') && c.objection) {
        const step = newStep();
        const objectionRecord: Record<string, unknown> = { objection: c.objection.text, learnerIs: c.objection.learnerIs, slotFilled: c.objection.slotFilled };
        try {
            const result = await timed(step, () =>
                client(`${c.id}:objection`, step).generate(
                    'WHITEBOARD_OBJECTION',
                    objectionPrompt({ title: c.lesson, excerpts: c.passage, board: promptBoard, slotFilled: c.objection!.slotFilled, objection: c.objection!.text }),
                    { system: OBJECTION_SYSTEM_PROMPT, check: data => checkObjection(objectionSchema.parse(data), units) }
                )
            );
            const value = objectionSchema.parse(result.data);
            Object.assign(objectionRecord, { result: value, quoteMatch: value.quote ? findQuote(value.quote, value.at, units) : null, problems: checkObjection(value, units) });
        } catch (error) {
            objectionRecord.error = errorText(error);
            if (error instanceof StructuredOutputError) objectionRecord.problems = error.issues;
            if (error instanceof BudgetExceededError) throw error;
        }
        const firstRequest = step.requests[0];
        if (firstRequest) {
            try {
                const firstValue = objectionSchema.parse(JSON.parse(firstRequest.text));
                objectionRecord.firstReply = { problems: checkObjection(firstValue, units) };
            } catch {
                objectionRecord.firstReply = { problems: ['not a valid objection'] };
            }
        }
        Object.assign(objectionRecord, { ms: step.ms, requests: requestsOf(step) });
        record.objection = objectionRecord;
    }

    // 4. the answers the learner types, each checked on its own (the box is empty, so each is a first try unless it says otherwise)
    if (stages.has('check') && learnerAnswers[c.id]) {
        record.checks = [];
        let n = 0;
        for (const given of learnerAnswers[c.id]) {
            n++;
            const step = newStep();
            const typed = prepareLearnerAnswer(given.text);
            const previous = given.previous ?? [];
            const checkRecord: Record<string, unknown> = { id: `${c.id}-${n}`, kind: given.kind, typed, previous };
            try {
                const result = await timed(step, () =>
                    client(`${c.id}:check${n}`, step).generate(
                        'WHITEBOARD_ANSWER_CHECK',
                        answerCheckPrompt({ title: c.lesson, language: c.lang, excerpts: c.passage, board: promptBoard, previous, answer: typed }),
                        { system: ANSWER_CHECK_SYSTEM_PROMPT, check: data => checkAnswerCheck(answerCheckSchema.parse(data), checkContext(promptBoard, typed, previous.length)) }
                    )
                );
                const value = answerCheckSchema.parse(result.data);
                Object.assign(checkRecord, {
                    verdict: value.verdict,
                    reply: value.reply,
                    words: countWords(stripMarks(value.reply)),
                    sentences: countSentences(stripMarks(value.reply)),
                    problems: checkAnswerCheck(value, checkContext(promptBoard, typed, previous.length)),
                });
            } catch (error) {
                checkRecord.error = errorText(error);
                if (error instanceof StructuredOutputError) checkRecord.problems = error.issues;
                if (error instanceof BudgetExceededError) throw error;
            }
            const firstRequest = step.requests[0];
            if (firstRequest) {
                try {
                    checkRecord.firstReply = { problems: checkAnswerCheck(answerCheckSchema.parse(JSON.parse(firstRequest.text)), checkContext(promptBoard, typed, previous.length)) };
                } catch {
                    checkRecord.firstReply = { problems: ['not a valid answer check'] };
                }
            }
            Object.assign(checkRecord, { ms: step.ms, requests: requestsOf(step) });
            (record.checks as unknown[]).push(checkRecord);
        }
    }

    record.shown = board;
    return record;
}

/** Phase 2 of a case: a weak and a good explanation of its board, written by `learner`. */
async function explainCase(c: Case, board: WhiteboardBoard, learner: { weak: string; good: string }) {
    const units = unitsOf(c.passage);
    const explanations: Record<string, unknown> = {};
    for (const [kind, text] of [['weak', learner.weak], ['good', learner.good]] as const) {
        const step = newStep();
        const explanationRecord: Record<string, unknown> = { learnerText: text };
        try {
            const result = await timed(step, () =>
                client(`${c.id}:explain-${kind}`, step).generate(
                    'WHITEBOARD_EXPLANATION',
                    explanationPrompt({ language: c.lang, excerpts: c.passage, explain: board.explain, attempt: 1, learnerText: text }),
                    { system: EXPLANATION_SYSTEM_PROMPT, check: data => checkExplanation(explanationSchema.parse(data), board.explain.keyPoints.length) }
                )
            );
            const value = explanationSchema.parse(result.data);
            Object.assign(explanationRecord, { result: value, problems: checkExplanation(value, board.explain.keyPoints.length) });
        } catch (error) {
            explanationRecord.error = errorText(error);
            if (error instanceof StructuredOutputError) explanationRecord.problems = error.issues;
            if (error instanceof BudgetExceededError) throw error;
        }
        const firstRequest = step.requests[0];
        if (firstRequest) {
            try {
                const firstValue = explanationSchema.parse(JSON.parse(firstRequest.text));
                explanationRecord.firstReply = { problems: checkExplanation(firstValue, board.explain.keyPoints.length) };
            } catch {
                explanationRecord.firstReply = { problems: ['not a valid explanation check'] };
            }
        }
        Object.assign(explanationRecord, { ms: step.ms, requests: requestsOf(step) });
        explanations[kind] = explanationRecord;
    }
    return explanations;
}

/**
 * One request writes the learner's two explanations for every board, so they answer the question this board asked.
 * The test data comes from the same model family as the tutor; the reviewer reads it too.
 */
async function writeLearners(items: Array<{ c: Case; board: WhiteboardBoard }>): Promise<Record<string, { weak: string; good: string }>> {
    const step = newStep();
    const names = { en: 'English', vi: 'Vietnamese' };
    const prompt = [
        'Each item below is a lesson passage and a question that a learner must answer without the lesson in front of them. For each item write two answers, as a real learner would type them, in the language of the passage:',
        '- "good": one to three plain sentences, in their own words, that answer the question and show every idea the passage gives for it.',
        '- "weak": one or two plain sentences that sound sure but miss or confuse the idea described under "The weak answer misses". Do not mention that it is weak.',
        'Reply with only a JSON array of {"id","good","weak"}.',
        ...items.map(({ c, board }) =>
            [`## ${c.id}`, `Language: ${names[c.lang]}`, `<passage>\n${c.passage}\n</passage>`, `Question: ${board.explain.question}`, `The weak answer misses: ${c.weakMissing}`].join('\n')
        ),
    ].join('\n\n');
    const result = await timed(step, () =>
        client('learners', step).generate('WHITEBOARD_ANSWER', prompt, { system: 'You write realistic test data for a learning app. Reply with JSON only.' })
    );
    const json = extractJson(String(result.data));
    if (!json.ok) throw new Error('The learner texts are not valid JSON.');
    const learners = Object.fromEntries((json.value as Array<{ id: string; good: string; weak: string }>).map(item => [item.id, { good: item.good, weak: item.weak }]));
    writeFileSync(join(out, 'learners.json'), JSON.stringify({ requests: requestsOf(step), learners }, null, 2));
    return learners;
}

async function pool<T>(items: T[], work: (item: T) => Promise<void>) {
    const queue = [...items];
    await Promise.all(
        Array.from({ length: concurrency }, async () => {
            for (let item = queue.shift(); item; item = queue.shift()) await work(item);
        })
    );
}

async function main() {
    const records = new Map<string, Record<string, unknown>>();
    const failures: string[] = [];

    // phase 1: the board, one question and one objection for each passage
    await pool(cases, async c => {
        const started = Date.now();
        try {
            const record = await runCase(c);
            records.set(c.id, record);
            const board = record.board as { passed: boolean; requests: unknown[] };
            console.log(`${c.id}  board ${board.passed ? 'ok' : 'FAILED'} (${board.requests.length} requests)  ${((Date.now() - started) / 1000).toFixed(0)}s  used ${budget.used}`);
        } catch (error) {
            failures.push(`${c.id}: ${errorText(error)}`);
            console.log(`${c.id}  ${error instanceof BudgetExceededError ? error.message : 'FAILED: ' + errorText(error)}`);
        }
    });

    // phase 2: the learner's explanations, then their checks
    const withBoard = cases.flatMap(c => {
        const board = records.get(c.id)?.shown as WhiteboardBoard | undefined;
        return board ? [{ c, board }] : [];
    });
    if (stages.has('explain') && withBoard.length > 0 && failures.length === 0) {
        const learners = await writeLearners(withBoard);
        await pool(withBoard, async ({ c, board }) => {
            const learner = learners[c.id];
            if (!learner) return void failures.push(`${c.id}: no learner text`);
            try {
                const explanations = await explainCase(c, board, learner);
                records.get(c.id)!.explanations = explanations;
                console.log(`${c.id}  explanations done  used ${budget.used}`);
            } catch (error) {
                failures.push(`${c.id}: ${errorText(error)}`);
            }
        });
    }

    for (const [id, record] of records) writeFileSync(join(out, 'cases', `${id}.json`), JSON.stringify(record, null, 2));
    writeFileSync(join(out, 'results.json'), JSON.stringify({ cases: which, concurrency, requestsUsed: budget.used, failures, results: [...records.values()] }, null, 2));
    console.log(`\n${records.size}/${cases.length} cases finished with ${budget.used} requests. Failures: ${failures.length ? failures.join(' | ') : 'none'}. Raw outputs: ${out}`);
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
