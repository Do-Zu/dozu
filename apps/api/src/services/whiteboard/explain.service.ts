import { llmClient, parseModelSelection, StructuredOutputError, type LlmClient } from '@/ai';
import { BadRequest } from '@/core/error';
import { loadLessonSource, type LessonSource } from '@/services/chat/lessonSource';
import type { BoardLanguage } from './boardChecks';
import { kindPromptOf, parseBoardKind, parsePassage, readPassage } from './boardPassage';
import type { Move } from './explain/format';
import { explainPrompts } from './explain/prompts';
import type { StepQuestion } from './explain/questionFormat';
import { questionPrompts } from './explain/questionPrompts';
import { runQuestionSession, QUESTIONS_TIMEOUT_MS, type QuestionStreamer, type QuestionSummary } from './explain/questionSession';
import { runExplainSession, type ExplainStreamer } from './explain/session';
import logger from '@/utils/logger';
import { isLanguage, MAX_CONFUSION_LENGTH, optionalText } from './lessonBoard.service';

/**
 * A passage explained step by step (docs/whiteboard-guided-session.md), as a trial that learners do not see. The explanation
 * is written by the learner's own Provider with the prompts and checks of the AI test (`./explain`), and streamed: the plan,
 * then each step once it has passed its checks. Unchecked text is never handed over. **Nothing is stored**: there is no
 * repository here, and the learner's saved board is never read, replaced or deleted. The trial has no final question, so
 * the request to the Provider stops when every step of the plan is told.
 *
 * **The question after each step** (docs/whiteboard-step-questions.md) is written in a request of its own, once every step is
 * told and the page has been handed `completed`. Whatever goes wrong with it (the Provider fails, the reply is nonsense, it takes
 * too long) only leaves the steps without a question: it never shows an error and never changes a step.
 */

/** A sentence as the player reads it: its words, where they come from, and what happens on the board while they are told. */
export interface ExplainedSentence {
    say: string;
    source: 'lesson' | 'added';
    at: string;
    moves: Move[];
}

export interface ExplainedStep {
    name: string;
    sentences: ExplainedSentence[];
}

export type ExplainStreamEvent =
    | { type: 'plan'; title: string; steps: string[] }
    | { type: 'step'; index: number; step: ExplainedStep }
    /** `words`: a few plain words would help the learner more than a board, so the page offers the lesson chat. */
    | { type: 'completed'; outcome: 'complete' | 'words'; steps: number }
    /** After `completed`, if at all: the question that closes a step (`index` from 0, as for `step`). Never any error. */
    | { type: 'question'; index: number; question: StepQuestion };

export interface ExplainDeps {
    llm: Pick<LlmClient, 'stream'>;
    loadSource: (topicId: number) => Promise<LessonSource | null>;
    /** How long the request for questions may take before it is given up. */
    questionsTimeoutMs?: number;
    /** Where the counts of a request for questions go: numbers and reason codes only. */
    onQuestionSummary?: (summary: QuestionSummary) => void;
}

const logQuestions = (summary: QuestionSummary) => logger.info('Explanation questions', summary);

const defaultDeps: ExplainDeps = { llm: llmClient, loadSource: loadLessonSource, onQuestionSummary: logQuestions };

export interface ExplainRequest {
    userId: number;
    topicId: number;
    title: string;
    passage: unknown;
    kind: unknown;
    confusion?: unknown;
    language?: unknown;
    model?: unknown;
    /** Whether the learner wants the question after each step: `false` when they turned questions off, and then none is asked for. */
    questions?: unknown;
}

export function createExplainService(deps: ExplainDeps = defaultDeps) {
    return {
        /**
         * Checks the request now, so a bad one fails before any request to the Provider, then returns the events. Closing the
         * connection (`abortSignal`) stops the Provider and ends the events. A failure after some steps is thrown after them,
         * with the code of the Provider's own error or `invalid_output`.
         */
        async explain(request: ExplainRequest, abortSignal?: AbortSignal): Promise<AsyncGenerator<ExplainStreamEvent, void, unknown>> {
            const { topicId, title } = request;
            const source = await deps.loadSource(topicId);
            if (!source) throw new BadRequest('Boards are not available for this lesson');

            const kind = parseBoardKind(request.kind);
            // a term is answered in the lesson chat, and never with a board or an explanation
            if (kind === 'term') throw new BadRequest('A term is answered in the lesson chat');
            const text = readPassage(source, parsePassage(request.passage, source));
            const language: BoardLanguage = request.language === undefined ? 'en' : (request.language as BoardLanguage);
            if (!isLanguage(language)) throw new BadRequest('language must be "en" or "vi"');
            const confusion = optionalText(request.confusion, 'confusion', MAX_CONFUSION_LENGTH);
            const selection = parseModelSelection(request.model);
            if (request.questions !== undefined && typeof request.questions !== 'boolean') throw new BadRequest('questions must be true or false');
            const wantsQuestions = request.questions !== false;

            const prompts = explainPrompts({ title, kind: kindPromptOf(kind), language, sourceKind: source.kind, excerpts: text.excerpts, confusion: confusion || undefined });
            const streamer: ExplainStreamer = (prompt, options) =>
                deps.llm.stream('WHITEBOARD_EXPLAIN', prompt, {
                    system: options.system,
                    selection,
                    abortSignal: options.signal,
                    // the Provider may bill every request: the one redo of the session is the only repeat
                    maxRetries: 0,
                    reasoningEffort: 'low',
                });

            const questionStreamer: QuestionStreamer = (prompt, options) =>
                deps.llm.stream('WHITEBOARD_EXPLAIN_QUESTIONS', prompt, {
                    system: options.system,
                    selection,
                    abortSignal: options.signal,
                    // the Provider may bill every request, and there is no redo: the questions are asked for once
                    maxRetries: 0,
                    reasoningEffort: 'low',
                });
            const questions = wantsQuestions
                ? {
                      streamer: questionStreamer,
                      timeoutMs: deps.questionsTimeoutMs ?? QUESTIONS_TIMEOUT_MS,
                      onSummary: deps.onQuestionSummary,
                      prompts: (steps: ExplainedStep[]) => questionPrompts({ title, language, sourceKind: source.kind, excerpts: text.excerpts, confusion: confusion || undefined, steps }),
                  }
                : undefined;

            return events({ streamer, prompts, context: { units: text.units, language }, signal: abortSignal, questions });
        },
    };
}

/** What the player reads from a name: the same name in another case or with other spaces is the same name. */
const sameName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * The player draws and reads the things a move names as the words it is given, so a move that says "a2" would show "a2". This gives
 * each id on the board a label that stays apart from the others ("blood" and "blood (2)"), and puts the label in the place of the
 * id where the player shows it: the two sides of a comparison, and the things a search looks through and the one it found. Everything
 * else still names things by id, which the player resolves to the thing placed (and never to a chip or a side, whose labels it keeps
 * apart from the things' own names).
 */
function createLabels() {
    const labels = new Map<string, string>();
    const taken = new Set<string>();
    const distinct = (name: string, used: Set<string>) => {
        let label = name;
        for (let n = 2; used.has(sameName(label)); n++) label = `${name} (${n})`;
        return label;
    };
    return {
        /** A thing placed: its label, which is its name, or its name with a number when an earlier thing has it. */
        place(id: string, name: string) {
            const label = distinct(name, taken);
            taken.add(sameName(label));
            labels.set(id, label);
            return label;
        },
        /** Written text is its own label; text written twice keeps one label, and the player points both at the first. */
        write(id: string, text: string) {
            taken.add(sameName(text));
            labels.set(id, text);
        },
        named: (id: string) => labels.get(id) ?? id,
        /** The things looked through, each with a label of its own in the list, and the label of the one that was found. */
        through(ids: string[], found: string) {
            const used = new Set<string>();
            const through = ids.map(id => {
                const label = distinct(labels.get(id) ?? id, used);
                used.add(sameName(label));
                return label;
            });
            const at = ids.indexOf(found);
            return { through, found: at >= 0 ? through[at] : labels.get(found) ?? found };
        },
    };
}

interface QuestionsAsked {
    streamer: QuestionStreamer;
    timeoutMs: number;
    onSummary?: (summary: QuestionSummary) => void;
    prompts: (steps: ExplainedStep[]) => { system: string; first: string };
}

async function* events(input: Parameters<typeof runExplainSession>[0] & { questions?: QuestionsAsked }): AsyncGenerator<ExplainStreamEvent, void, unknown> {
    const { questions, ...session } = input;
    const board = createLabels();
    const told: ExplainedStep[] = [];
    for await (const event of runExplainSession(session)) {
        if (event.type === 'plan') {
            yield { type: 'plan', title: event.plan.title, steps: event.plan.steps.map(step => step.name) };
        } else if (event.type === 'step') {
            const sentences = event.step.sentences.map(({ say, source, at, move }): ExplainedSentence => {
                // the trial looks up no pictures: a picture move would draw an empty frame, so the words are told with no move. The thing it
                // belongs to was placed by an earlier sentence, and later moves still name it by its id
                if (move.type === 'picture') return { say, source, at, moves: [] };
                if (move.type === 'place') return { say, source, at, moves: [{ ...move, name: board.place(move.id, move.name) }] };
                if (move.type === 'write') board.write(move.id, move.text);
                if (move.type === 'compare') return { say, source, at, moves: [{ ...move, a: board.named(move.a), b: board.named(move.b) }] };
                if (move.type === 'search') return { say, source, at, moves: [{ ...move, ...board.through(move.through, move.found) }] };
                return { say, source, at, moves: [move] };
            });
            const step = { name: event.step.name, sentences };
            told.push(step);
            yield { type: 'step', index: event.index, step };
        } else if (event.stopped === 'provider') {
            // the Provider's own error, so its code (no provider, over quota, signed out...) is the one `make` gives
            throw event.error;
        } else if (event.stopped === 'redo-failed') {
            throw new StructuredOutputError('The explanation could not be finished: it did not pass the checks of the app.', '', event.problems);
        } else {
            const outcome = event.better === 'words' ? 'words' : 'complete';
            // the explanation is finished for the page here, before the request for questions begins
            yield { type: 'completed', outcome, steps: event.steps };
            if (questions && outcome === 'complete' && told.length > 0 && !session.signal?.aborted) {
                yield* askQuestions(told, session.context.language, questions, session.signal);
            }
        }
    }
}

/** The questions of the told steps: a failure of any kind is not thrown, it only ends the questions. */
async function* askQuestions(steps: ExplainedStep[], language: BoardLanguage, asked: QuestionsAsked, signal?: AbortSignal): AsyncGenerator<ExplainStreamEvent, void, unknown> {
    try {
        yield* runQuestionSession({ streamer: asked.streamer, prompts: asked.prompts(steps), steps, language, signal, timeoutMs: asked.timeoutMs, onSummary: asked.onSummary });
    } catch {
        // the session does not throw, and this is the last line of defence: the steps stay as they were told
    }
}

export const explainService = createExplainService();
