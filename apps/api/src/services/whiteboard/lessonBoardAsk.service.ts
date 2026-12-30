import {
    llmClient,
    parseModelSelection,
    ProviderError,
    StructuredOutputError,
    type LlmClient,
} from '@/ai';
import { objectionSchema, type WhiteboardObjection } from '@/ai/schemas';
import { extractJson } from '@/ai/structured';
import { BadRequest, NotFoundError } from '@/core/error';
import {
    findLessonBoard,
    modifyLessonBoard,
    type LessonBoardChange,
    type LessonBoardKey,
    type LessonBoardRow,
} from '@/repositories/whiteboard/lessonBoard.repo';
import { loadLessonSource, type LessonSource } from '@/services/chat/lessonSource';
import { createAnswerGuard } from './answerGuard';
import { createAnswerParser, writeAnswerPart, type AnswerPart } from './answerMarks';
import {
    insertExchange,
    parseAskBody,
    parseObjectionText,
    parseRequestId,
    readMessages,
    type StoredMessage,
    type StoredObjection,
} from './boardMessages';
import { readPassage, type BoardPassage } from './boardPassage';
import { boardOf, isFilled, objectionsFor, promptBoardOf, readProgress, revealOf } from './lessonBoard.service';
import { checkObjectionReply, type SecretBox } from './objectionChecks';
import {
    ANSWER_SYSTEM_PROMPT,
    answerPrompt,
    OBJECTION_SYSTEM_PROMPT,
    objectionPrompt,
    type PromptTurn,
} from './whiteboard.prompt';

/**
 * Questions about a board, streamed, and "I disagree" (docs/lesson-whiteboard.md, stories 4, 5 and 6; F18, F19). A
 * question and its answer are kept with the board in `messages`, never in the lesson chat; an objection and what the
 * tutor judged are kept in `progress` for the review card of step 5 (F24). Every write goes through `modify`, which
 * works the change out from the row as it is at the write: a stopped answer that finishes late must not undo "Show
 * the answer", a check, a draft or an objection.
 */

/** Low, so that answers stay close to the lesson, as in the lesson chat. */
const ANSWER_TEMPERATURE = 0.3;

export type AskEvent =
    /** Text of the answer with whole places and `[general]` marks, and none of the board's own. */
    | { type: 'text'; text: string }
    /** The answer mentions a part of the board, which lights up. */
    | { type: 'light'; partId: string }
    /** The learner asked outright for the answer: "Show the answer" comes beside the reply. */
    | { type: 'offer' }
    /** The answer is complete and saved. */
    | { type: 'completed'; message: StoredMessage };

export interface LessonBoardAskRepo {
    find(key: LessonBoardKey): Promise<LessonBoardRow | undefined>;
    modify(
        key: LessonBoardKey,
        boardId: number,
        change: (row: LessonBoardRow) => LessonBoardChange | undefined
    ): Promise<LessonBoardRow | undefined>;
}

export interface LessonBoardAskDeps {
    llm: Pick<LlmClient, 'generate' | 'stream'>;
    repo: LessonBoardAskRepo;
    loadSource: (topicId: number) => Promise<LessonSource | null>;
    now: () => number;
}

const defaultDeps: LessonBoardAskDeps = {
    llm: llmClient,
    repo: { find: findLessonBoard, modify: modifyLessonBoard },
    loadSource: loadLessonSource,
    now: () => Date.now(),
};

export interface AskRequest extends LessonBoardKey {
    title: string;
    body: unknown;
    model?: unknown;
}

export interface ObjectRequest extends LessonBoardKey {
    title: string;
    body: unknown;
    model?: unknown;
}

export interface ObjectionResult {
    verdict: StoredObjection['verdict'];
    reply: string | null;
    quote: string;
    at: string;
    /** Empty while the box is empty: a correction can state the answer. */
    correction: string;
    objections: StoredObjection[];
}

const secretOf = (row: LessonBoardRow): SecretBox => {
    const board = boardOf(row);
    const reveal = revealOf(board);
    return { answerTitle: reveal.title, at: reveal.at, quote: reveal.quote };
};

/** The verdict of an objection whose reply failed its checks twice is all the app needs. */
function verdictOf(error: StructuredOutputError): WhiteboardObjection | undefined {
    const json = extractJson(error.rawText);
    const parsed = json.ok ? objectionSchema.safeParse(json.value) : undefined;
    return parsed?.success ? parsed.data : undefined;
}

export function createLessonBoardAskService(deps: LessonBoardAskDeps = defaultDeps) {
    async function* answer(input: {
        key: LessonBoardKey;
        boardId: number;
        id: string;
        question: string;
        partId?: string;
        prompt: string;
        slotFilled: boolean;
        /** While the box is empty, what the reply must not state. */
        secret: SecretBox | null;
        partIds: string[];
        kind: 'video' | 'pdf';
        selection: ReturnType<typeof parseModelSelection>;
        sentAt: number;
        abortSignal?: AbortSignal;
    }): AsyncGenerator<AskEvent, void, unknown> {
        const { key, boardId, id, question, partId, prompt, slotFilled, partIds, kind, selection, sentAt, abortSignal } = input;
        const parser = createAnswerParser({ kind, partIds });
        const guard = input.secret ? createAnswerGuard(input.secret) : null;

        let text = '';
        const lit: string[] = [];
        let offered = false;
        let failed = false;
        let completed: StoredMessage | undefined;

        // a reply that states the answer is a failed one: nothing of it is kept, and the question goes back to the box
        const say = (chunk: string | null): AskEvent[] => {
            if (chunk === null) throw new StructuredOutputError('The model stated the answer of the empty box', '', []);
            if (!chunk) return [];
            text += chunk;
            return [{ type: 'text', text: chunk }];
        };

        // what the parser hands over, as events: only whole marks reach the web client
        const events = (parts: AnswerPart[]): AskEvent[] => {
            const out: AskEvent[] = [];
            let chunk = '';
            const flush = () => {
                if (chunk) out.push(...say(guard ? guard.push(chunk) : chunk));
                chunk = '';
            };
            for (const part of parts) {
                if (part.type === 'light') {
                    flush();
                    if (!lit.includes(part.partId)) {
                        lit.push(part.partId);
                        out.push({ type: 'light', partId: part.partId });
                    }
                } else if (part.type === 'offer') {
                    flush();
                    // the button is for a box that is still empty
                    if (!slotFilled && !offered) {
                        offered = true;
                        out.push({ type: 'offer' });
                    }
                } else {
                    chunk += writeAnswerPart(part);
                }
            }
            flush();
            return out;
        };

        try {
            const deltas = deps.llm.stream('WHITEBOARD_ANSWER', prompt, {
                system: ANSWER_SYSTEM_PROMPT,
                temperature: ANSWER_TEMPERATURE,
                selection,
                abortSignal,
                // the Provider may bill every request: a failure is shown once and the learner decides
                maxRetries: 0,
            });
            for await (const delta of deltas) {
                if (abortSignal?.aborted) break;
                for (const event of events(parser.push(delta))) yield event;
            }
            if (!abortSignal?.aborted) {
                for (const event of events(parser.end())) yield event;
                if (guard) for (const event of say(guard.end(false))) yield event;
            }
            if (!text.trim() && !abortSignal?.aborted) throw new ProviderError('The model sent no reply', 502);
        } catch (error) {
            failed = true;
            throw error;
        } finally {
            // Also when the learner stops the answer (or leaves): what they have read stays, marked as stopped. A failed
            // answer is not saved, and neither is a stopped one that had written nothing yet.
            const stopped = abortSignal?.aborted === true;
            // words the guard was still holding when the learner stopped are part of what had arrived
            if (!failed && stopped && guard) text += guard.end(true) ?? '';
            if (!failed && text.trim()) {
                const message = await keep({ key, boardId, id, question, partId, text, lit, offered, stopped, sentAt });
                // a consumer that has gone cannot read it: the answer is complete only when nobody stopped it
                if (message && !stopped) completed = message;
            }
        }
        if (completed) yield { type: 'completed', message: completed };
    }

    /** Writes the question and its answer once, in the order the learner asked, whatever else was written meanwhile. */
    async function keep(input: {
        key: LessonBoardKey;
        boardId: number;
        id: string;
        question: string;
        partId?: string;
        text: string;
        lit: string[];
        offered: boolean;
        stopped: boolean;
        sentAt: number;
    }): Promise<StoredMessage | undefined> {
        const { key, boardId, id, question, partId, text, lit, offered, stopped, sentAt } = input;
        const reply: StoredMessage = {
            id: `${id}:a`,
            role: 'tutor',
            text,
            ...(lit.length > 0 ? { lit } : {}),
            ...(offered ? { offersAnswer: true } : {}),
            ...(stopped ? { stopped: true } : {}),
            sentAt,
        };
        const asked: StoredMessage = { id, role: 'user', text: question, ...(partId ? { partId } : {}), sentAt };
        const saved = await deps.repo.modify(key, boardId, current => ({
            messages: insertExchange(readMessages(current.messages), [asked, reply]),
        }));
        return saved ? reply : undefined;
    }

    return {
        /**
         * Checks the question now, so a bad one fails before any stream starts, then returns the answer's events.
         * Closing the connection (`abortSignal`) stops the provider and saves what had arrived.
         */
        async ask(request: AskRequest, abortSignal?: AbortSignal): Promise<AsyncGenerator<AskEvent, void, unknown>> {
            const { userId, topicId, title } = request;
            const key = { userId, topicId };
            const row = await deps.repo.find(key);
            if (!row) throw new NotFoundError('This lesson has no unfinished board');
            const board = boardOf(row);
            const body = parseAskBody(request.body, board.parts.map(part => part.id));
            const selection = parseModelSelection(request.model);

            const source = await deps.loadSource(topicId);
            if (!source) throw new BadRequest('Boards are not available for this lesson');

            const progress = readProgress(row.progress);
            const slotFilled = isFilled(progress);
            const secret = slotFilled ? null : secretOf(row);
            const history: PromptTurn[] = readMessages(row.messages).map(message => ({
                role: message.role === 'user' ? 'user' : 'assistant',
                content: message.text,
            }));
            const prompt = answerPrompt({
                title,
                kind: source.kind,
                excerpts: readPassage(source, row.passage as BoardPassage).excerpts,
                board: promptBoardOf(board),
                slotFilled,
                learner: body.facts,
                history,
                question: body.question,
            });

            return answer({
                key,
                boardId: row.boardId,
                id: body.id,
                question: body.question,
                partId: body.partId,
                prompt,
                slotFilled,
                secret,
                partIds: board.parts.map(part => part.id),
                kind: source.kind,
                selection,
                sentAt: deps.now(),
                abortSignal,
            });
        },

        /** "I disagree" (story 6): one request to the provider, or two when the reply fails its checks the first time. */
        async object(request: ObjectRequest, abortSignal?: AbortSignal): Promise<ObjectionResult> {
            const { userId, topicId, title } = request;
            const key = { userId, topicId };
            if (typeof request.body !== 'object' || request.body === null) throw new BadRequest('The body must be an object');
            const body = request.body as Record<string, unknown>;
            const id = parseRequestId(body.id);
            const objection = parseObjectionText(body.objection);
            const selection = parseModelSelection(request.model);

            const row = await deps.repo.find(key);
            if (!row) throw new NotFoundError('This lesson has no unfinished board');
            const board = boardOf(row);
            const source = await deps.loadSource(topicId);
            if (!source) throw new BadRequest('Boards are not available for this lesson');
            const slotFilled = isFilled(readProgress(row.progress));
            const secret = slotFilled ? null : secretOf(row);
            const sentAt = deps.now();

            const kept = readProgress(row.progress).objections.find(entry => entry.id === id);
            if (kept) return resultOf(kept, slotFilled, readProgress(row.progress).objections);

            const asked = objectionPrompt({
                title,
                excerpts: readPassage(source, row.passage as BoardPassage).excerpts,
                board: promptBoardOf(board),
                slotFilled,
                objection,
            });

            let judged: WhiteboardObjection;
            let reply: string | null;
            try {
                const result = await deps.llm.generate('WHITEBOARD_OBJECTION', asked, {
                    system: OBJECTION_SYSTEM_PROMPT,
                    selection,
                    abortSignal,
                    maxRetries: 0,
                    check: data => checkObjectionReply(objectionSchema.parse(data), source.units, secret),
                });
                judged = objectionSchema.parse(result.data);
                reply = judged.reply;
            } catch (error) {
                // the second reply failed its checks too: the learner gets the verdict, and the app writes the pointer
                const found = error instanceof StructuredOutputError && !abortSignal?.aborted ? verdictOf(error) : undefined;
                if (!found) throw error;
                judged = found;
                reply = null;
            }
            if (abortSignal?.aborted) throw new BadRequest('The request was cancelled');

            const stored: StoredObjection = {
                id,
                text: objection,
                verdict: judged.verdict,
                reply,
                // a reply that failed its checks may point at the line that holds the answer: it keeps no quote
                quote: reply === null ? '' : judged.quote,
                at: reply === null ? '' : judged.at,
                correction: judged.correction,
                afterAnswer: slotFilled,
                sentAt,
            };

            // added to the progress as it is now: the learner may have checked, shown the answer or saved a draft meanwhile
            let nowFilled = slotFilled;
            const saved = await deps.repo.modify(key, row.boardId, current => {
                const now = readProgress(current.progress);
                nowFilled = isFilled(now);
                if (now.objections.some(entry => entry.id === id)) return undefined;
                const objections = [...now.objections, stored].sort((a, b) => a.sentAt - b.sentAt).slice(-20);
                return { progress: { ...now, objections } };
            });
            if (!saved) throw new NotFoundError('This lesson has no unfinished board');
            return resultOf(stored, nowFilled, readProgress(saved.progress).objections);
        },
    };
}

function resultOf(objection: StoredObjection, filled: boolean, all: StoredObjection[]): ObjectionResult {
    return {
        verdict: objection.verdict,
        reply: objection.reply,
        quote: objection.quote,
        at: objection.at,
        correction: filled ? objection.correction : '',
        objections: objectionsFor(all, filled),
    };
}

export const lessonBoardAskService = createLessonBoardAskService();
