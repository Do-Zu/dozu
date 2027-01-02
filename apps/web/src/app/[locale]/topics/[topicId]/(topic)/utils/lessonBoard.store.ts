import { appendSpoken } from '@/lib/voice/audio.utils';
import { isStepQuestion, type StepQuestion } from '@/components/whiteboard-player/questions';
import type { Step as PlayerStep } from '@/components/whiteboard-player/types';
import { createBoardStore, type BoardStore } from '@/components/whiteboard/boardStore';
import { SERVER_ERROR_CODES, type GenerateErrorCode } from '@/hooks/generate/generateStream';
import {
    LessonBoardRequestError,
    type AnswerResult,
    type AnswerReveal,
    type AskBody,
    type AskEvent,
    type BoardKind,
    type BoardMessage,
    type BoardLanguage,
    type BoardOverview,
    type BoardSnapshot,
    type ChatReason,
    type ExplainBody,
    type ExplainEvent,
    type MakeBoardBody,
    type MakeOutcome,
    type ObjectionBody,
    type ObjectionResult,
    type SaveBoardBody,
    type StoredAnswer,
} from '../types/lessonBoard.type';
import { askFactsOf } from './boardFacts.utils';
import type { BoardPassage } from './boardPassage.utils';

/**
 * One lesson's board, with no React in it. It lives above the lesson, so hiding the lesson, closing the board or
 * leaving the screen cannot lose what the learner typed or drew. Nothing is sent to the provider except by a call
 * the learner asked for, and a failed call is never sent again by itself: the provider bills every request.
 */

export type BoardPhase =
    /** Nothing is open. */
    | 'closed'
    /** F8: the lesson already has a board, and the learner asked for another. */
    | 'exists'
    /** F3: the kind of stuck, the confusion and the passage. */
    | 'choose'
    /** No provider is set up. */
    | 'noProvider'
    /** F7: the AI could not see what the learner points at. */
    | 'screen'
    | 'making'
    /** F5, F6: the lesson chat answers instead. */
    | 'chat'
    /** The trial of the explaining board: a step-by-step explanation of the passage that is told while it arrives. Nothing is stored. */
    | 'explaining'
    | 'board';

export interface BoardRequest {
    passage: BoardPassage;
    /** "12:10 to 13:15", or "page 4". */
    label: string;
    /** How many words the passage has, for the limit of F4 (a video's count is worked out from its lines again when the passage moves). */
    words: number;
    kind: BoardKind;
    confusion: string;
    /** F7: what the learner wrote about the screen. */
    screenNote: string;
}

export interface BoardError {
    message: string;
    code: GenerateErrorCode;
}

/** The one field to type in is the answer box or the question box. What was typed in each is kept. */
export type BoardMode = 'answer' | 'question';

/** The answer being written, as far as it has come. */
export interface Asking {
    id: string;
    question: string;
    partId: string | null;
    text: string;
    /** The parts the answer has lit so far, in the order it named them. */
    lit: string[];
    /** The learner asked outright: "Show the answer" comes beside the reply. */
    offersAnswer: boolean;
    sentAt: number;
}

export interface AskError extends BoardError {
    /** The question that was not answered. It is back in the box. */
    question: string;
}

/** An explanation of a passage as far as it has come. It lives here only while its panel is open. */
export interface Explanation {
    /** A new number for each request, so a player starts over when the learner asks again. */
    id: number;
    title: string;
    /** The names of the steps the writer planned. */
    plan: string[];
    /** The steps that passed their checks, in order. */
    steps: PlayerStep[];
    /** The question that closes each step, by step (from 0), as far as they have come. They come after the end and never change the status. */
    questions: Array<StepQuestion | undefined>;
    /**
     * No more questions will come: the connection they come on ended (finished, failed or was cut), or none were asked for. Until then a
     * step that ended without a question may still get one, so it does not go on by itself at once.
     */
    questionsEnded?: boolean;
    /** `arriving`: more may come. `complete`: every step is there. `lost`: it stopped before the end; what came is kept. */
    status: 'arriving' | 'complete' | 'lost';
    /** With `lost`: the provider stopped or the connection was lost (`provider`), or it answered and what came did not pass the checks (`checks`). */
    lostBecause?: 'provider' | 'checks';
    /** The line of the lesson the sentence being told comes from ('' when none). */
    lit: string;
    /** With `lost`: the learner asked again. These steps stay on screen until the first step of the new explanation arrives. */
    retrying?: boolean;
    /** With `lost`: why the last try to ask again failed, before it gave any step. The steps that are here are kept. */
    retryError?: BoardError | null;
}

export interface LessonBoardState {
    load: 'idle' | 'loading' | 'ready' | 'error';
    available: boolean;
    providerReady: boolean;
    /** The unfinished board stored for the lesson, if any. */
    existing: BoardSnapshot | null;
    phase: BoardPhase;
    request: BoardRequest | null;
    /** The explanation being told, while the phase is `explaining`. */
    explanation: Explanation | null;
    /** Where the lesson was paused when the learner got stuck: a video time in seconds, or a PDF page. */
    pausedAt: number | null;
    /** The request that failed, and why. Cleared by the next try. */
    error: BoardError | null;
    chatReason: ChatReason | null;
    /** The board that is open. */
    board: BoardSnapshot | null;
    /** What is typed in the box. */
    draft: string;
    checking: boolean;
    /** The last check failed (the provider did not answer): the answer is kept and nothing was counted. */
    checkError: BoardError | null;
    revealing: boolean;
    /** The last save failed: the next change tries again. */
    saveFailed: boolean;
    /** The board was closed while its last changes could not be saved: they are on this page only. */
    unsavedOnClose: boolean;
    /** The board is replacing another: the first request carries `replace`. */
    replacing: boolean;
    mode: BoardMode;
    /** The learner came back from the question box: the answer box takes the focus once it is there. */
    focusAnswer: boolean;
    /** What is typed in the question box. */
    askDraft: string;
    /** The part the next question is about (F18: "Ask about this"). */
    askScope: string | null;
    asking: Asking | null;
    /** The last answer failed: nothing was kept, and the question is back in the box. */
    askError: AskError | null;
    /** "I disagree" is open in place of the board. */
    objecting: boolean;
    objectionDraft: string;
    objectionBusy: boolean;
    objectionResult: ObjectionResult | null;
    objectionError: BoardError | null;
}

export interface LessonBoardApi {
    overview(): Promise<BoardOverview>;
    make(body: MakeBoardBody, signal: AbortSignal): Promise<MakeOutcome>;
    save(body: SaveBoardBody): Promise<unknown>;
    checkAnswer(answer: string, signal: AbortSignal): Promise<AnswerResult>;
    reveal(): Promise<{ answer: AnswerReveal }>;
    /** An answer as it streams. Closing `signal` ends it. */
    ask(body: AskBody, signal: AbortSignal): AsyncIterable<AskEvent>;
    /** An explanation of a passage as it streams (the trial). Closing `signal` ends it. */
    explain(body: ExplainBody, signal: AbortSignal): AsyncIterable<ExplainEvent>;
    object(body: ObjectionBody, signal: AbortSignal): Promise<ObjectionResult>;
    remove(): Promise<void>;
}

export interface LessonBoardStoreConfig {
    api: LessonBoardApi;
    language: () => BoardLanguage;
    /** Whether the learner wants the question after each step. The Local Service is told, and asks for none when they are off. On by default. */
    questionsOn?: () => boolean;
    /** How long after the last change a save is sent. */
    saveDelayMs?: number;
    /** A new id for a question or an objection. */
    newId?: () => string;
    now?: () => number;
}

/** What the Local Service holds of the learner's part of a board, to send only what differs. */
interface Saved {
    items: string;
    draft: string;
    askDraft: string;
    still: boolean;
}

/** The longest answer: the Local Service refuses more, so the box does not take more. */
export const ANSWER_MAX_LENGTH = 200;

const INITIAL: LessonBoardState = {
    load: 'idle',
    available: false,
    providerReady: false,
    existing: null,
    phase: 'closed',
    request: null,
    explanation: null,
    pausedAt: null,
    error: null,
    chatReason: null,
    board: null,
    draft: '',
    checking: false,
    checkError: null,
    revealing: false,
    saveFailed: false,
    unsavedOnClose: false,
    replacing: false,
    mode: 'answer',
    focusAnswer: false,
    askDraft: '',
    askScope: null,
    asking: null,
    askError: null,
    objecting: false,
    objectionDraft: '',
    objectionBusy: false,
    objectionResult: null,
    objectionError: null,
};

const isServerCode = (code: unknown): code is (typeof SERVER_ERROR_CODES)[number] =>
    typeof code === 'string' && (SERVER_ERROR_CODES as readonly string[]).includes(code);

/** A failed call, as the screens tell it. */
export function errorOf(error: unknown): BoardError {
    if (error instanceof LessonBoardRequestError) {
        const code: GenerateErrorCode = isServerCode(error.errorCode)
            ? error.errorCode
            : error.status === undefined
              ? 'connection_lost'
              : 'request_failed';
        return { message: error.message, code };
    }
    return { message: error instanceof Error ? error.message : 'The request failed', code: 'connection_lost' };
}

const isAborted = (error: unknown) =>
    error instanceof Error &&
    (error.name === 'CanceledError' ||
        error.name === 'AbortError' ||
        (error as { code?: string }).code === 'ERR_CANCELED');

/** The longest question: the Local Service keeps a draft of this many characters. */
export const ASK_MAX_LENGTH = 400;
export const OBJECTION_MAX_LENGTH = 500;

const clampTo = (limit: number) => (text: string) => Array.from(text).slice(0, limit).join('');
export const clampAnswer = clampTo(ANSWER_MAX_LENGTH);
/**
 * Typing never passes a box's limit. Spoken text can (it is kept whole, not cut), and then the box takes only changes
 * that do not make it longer.
 */
const clampTyped = (text: string, current: string, limit: number) => clampTo(Math.max(limit, Array.from(current).length))(text);
export const isOverLimit = (text: string, limit: number) => Array.from(text.trim()).length > limit;
/** The most spoken text a box keeps: what the Local Service saves as a draft (boardPatch.ts, MAX_DRAFT). */
const SPOKEN_MAX_LENGTH = 4000;
const clampSpoken = clampTo(SPOKEN_MAX_LENGTH);
const clampObjection = clampTo(OBJECTION_MAX_LENGTH);

/** A snapshot from an older Local Service has no questions: it reads as a board with none. */
const withDefaults = (board: BoardSnapshot): BoardSnapshot => ({
    ...board,
    messages: board.messages ?? [],
    askDraft: board.askDraft ?? '',
    objections: board.objections ?? [],
    doubted: board.doubted ?? false,
    stillDisagrees: board.stillDisagrees ?? false,
});

export function createLessonBoardStore(config: LessonBoardStoreConfig) {
    const saveDelay = config.saveDelayMs ?? 1000;
    let state = INITIAL;
    let boardStore: BoardStore | null = null;
    let unsubscribeBoard: (() => void) | null = null;
    let controller: AbortController | null = null;
    /** The answer being written has a controller of its own: a check, a reveal or a save never ends it. */
    let askController: AbortController | null = null;
    let objectionController: AbortController | null = null;
    let localId = 0;
    const newId = config.newId ?? (() => globalThis.crypto?.randomUUID?.() ?? `q-${Date.now()}-${++localId}`);
    const now = config.now ?? (() => Date.now());
    let saveTimer: ReturnType<typeof setTimeout> | null = null;
    /** What the last save sent, to send only changes. */
    let savedItems = '';
    let savedDraft = '';
    let savedAskDraft = '';
    let savedStill = false;
    let disposed = false;
    const listeners = new Set<() => void>();

    const update = (patch: Partial<LessonBoardState>) => {
        if (disposed) return;
        state = { ...state, ...patch };
        listeners.forEach((listener) => listener());
    };

    const abortRequest = () => {
        controller?.abort();
        controller = null;
    };

    /** Takes the board's own store (items, moved parts, history) from what the Local Service kept. */
    function openBoard(opened: BoardSnapshot, unsentSince: Saved | null = null) {
        const board = withDefaults(opened);
        unsubscribeBoard?.();
        boardStore = createBoardStore({ saved: board.learnerItems });
        // a board reopened on this page is compared with what the Local Service holds, so what it never got is sent
        savedItems = unsentSince?.items ?? JSON.stringify(boardStore.getState().toSaved());
        savedDraft = unsentSince?.draft ?? board.draft;
        savedAskDraft = unsentSince?.askDraft ?? board.askDraft;
        savedStill = unsentSince?.still ?? board.stillDisagrees;
        let last = { items: boardStore.getState().items, moved: boardStore.getState().moved };
        unsubscribeBoard = boardStore.subscribe((s) => {
            // selection, tool and colour are not saved: only a change to the items or the moved parts is
            if (s.items === last.items && s.moved === last.moved) return;
            last = { items: s.items, moved: s.moved };
            scheduleSave();
        });
        update({
            board,
            existing: board,
            draft: board.draft,
            phase: 'board',
            checkError: null,
            checking: false,
            saveFailed: unsentSince !== null && state.saveFailed,
            unsavedOnClose: false,
            error: null,
            replacing: false,
            // a question typed and not sent is still there: the learner comes back to the box they were in
            mode: board.askDraft ? 'question' : 'answer',
            askDraft: board.askDraft,
            askScope: null,
            asking: null,
            askError: null,
            objecting: false,
            objectionDraft: '',
            objectionBusy: false,
            objectionResult: null,
            objectionError: null,
        });
        if (unsentSince) scheduleSave();
    }

    function currentPatch(): SaveBoardBody | null {
        if (!boardStore || !state.board) return null;
        const patch: SaveBoardBody = {};
        const items = boardStore.getState().toSaved();
        if (JSON.stringify(items) !== savedItems) patch.learnerItems = items;
        if (state.draft !== savedDraft) patch.draft = state.draft;
        if (state.askDraft !== savedAskDraft) patch.askDraft = state.askDraft;
        if (state.board.stillDisagrees && !savedStill) patch.stillDisagrees = true;
        return patch.learnerItems || patch.draft !== undefined || patch.askDraft !== undefined || patch.stillDisagrees ? patch : null;
    }

    function scheduleSave() {
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => void save(), saveDelay);
    }

    /** Sends what changed since the last save. A failure is kept and tried again with the next change, or when the board closes. */
    async function save(): Promise<void> {
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = null;
        const patch = currentPatch();
        if (!patch) {
            if (state.saveFailed) update({ saveFailed: false });
            return;
        }
        const sentItems = patch.learnerItems ? JSON.stringify(patch.learnerItems) : null;
        try {
            await config.api.save(patch);
            if (sentItems !== null) savedItems = sentItems;
            if (patch.draft !== undefined) savedDraft = patch.draft;
            if (patch.askDraft !== undefined) savedAskDraft = patch.askDraft;
            if (patch.stillDisagrees) savedStill = true;
            update({ saveFailed: false, unsavedOnClose: false });
        } catch {
            update({ saveFailed: true });
        }
    }

    function snapshotWith(change: Partial<BoardSnapshot>) {
        if (!state.board) return;
        const board = { ...state.board, ...change };
        update({ board, existing: board });
    }

    const makeBody = (extra: Partial<MakeBoardBody> = {}): MakeBoardBody => {
        const r = state.request!;
        return {
            passage: r.passage,
            kind: r.kind,
            confusion: r.confusion.trim() || undefined,
            screenNote: r.screenNote.trim() || undefined,
            replace: state.replacing || undefined,
            language: config.language(),
            ...extra,
        };
    };

    async function make(extra: Partial<MakeBoardBody> = {}): Promise<void> {
        if (!state.request || state.phase === 'making') return;
        abortRequest();
        // F5: "A term" is answered in the lesson chat. No request is made here: the page asks the chat.
        if (state.request.kind === 'term' && !extra.makeAnyway) {
            update({ phase: 'chat', chatReason: 'term', error: null });
            return;
        }
        const mine = new AbortController();
        controller = mine;
        const phaseBefore = state.phase;
        update({ phase: 'making', error: null, chatReason: null });
        try {
            const outcome = await config.api.make(makeBody(extra), mine.signal);
            if (controller !== mine || mine.signal.aborted) return;
            controller = null;
            if (outcome.outcome === 'board') openBoard(outcome.board);
            else if (outcome.outcome === 'chat') update({ phase: 'chat', chatReason: outcome.reason });
            else update({ phase: 'screen' });
        } catch (error) {
            if (controller !== mine || mine.signal.aborted || isAborted(error)) return; // cancelled, or the lesson was left
            controller = null;
            const failed = errorOf(error);
            if (error instanceof LessonBoardRequestError && error.errorCode === 'board_exists') {
                // the board was made in another window: the learner chooses again, with the stored one in view
                await loadOverview();
                update({ phase: state.existing ? 'exists' : phaseBefore });
                return;
            }
            update({
                phase: failed.code === 'no_provider' ? 'noProvider' : phaseBefore === 'screen' ? 'screen' : 'choose',
                error: failed.code === 'no_provider' ? null : failed,
                providerReady: failed.code === 'no_provider' ? false : state.providerReady,
            });
        }
    }

    let explainRuns = 0;

    /**
     * The trial of the explaining board: "Why it works" asks for a step-by-step explanation, which is told while it arrives.
     * One request to the provider; nothing is stored, and a request that fails is not sent again by itself. Before the first
     * step a failure sends the learner back to the choice; after it, what came is kept and the learner may ask again.
     */
    async function explain(): Promise<void> {
        const request = state.request;
        if (!request || request.kind === 'term' || state.phase === 'making') return;
        // asking again after a connection was lost: the steps that came stay on screen, with their own id so the player stays where it
        // is, until the first step of the new explanation arrives
        const kept = state.phase === 'explaining' && state.explanation?.status === 'lost' && state.explanation.steps.length > 0 ? state.explanation : null;
        if (kept?.retrying) return;
        abortRequest();
        const mine = new AbortController();
        controller = mine;
        const phaseBefore = state.phase;
        const id = ++explainRuns;
        /** The explanation in the state that this request writes to: the kept one until its first step arrives. */
        let shown = kept ? kept.id : id;
        let title = '';
        let planned: string[] = [];
        if (kept) update({ error: null, chatReason: null, explanation: { ...kept, retrying: true, retryError: null } });
        else update({ phase: 'explaining', error: null, chatReason: null, explanation: { id, title: '', plan: [], steps: [], questions: [], status: 'arriving', lit: '' } });
        const current = () => controller === mine && !mine.signal.aborted;
        const change = (patch: Partial<Explanation>) => {
            if (state.explanation?.id === shown) update({ explanation: { ...state.explanation, ...patch } });
        };
        const body: ExplainBody = { passage: request.passage, kind: request.kind, confusion: request.confusion.trim() || undefined, language: config.language(), questions: config.questionsOn ? config.questionsOn() !== false : true };
        /** The end came: the explanation is whole, and whatever happens to the connection after it (the questions still come on it) does not change it. */
        let finishedTelling = false;
        const finish = (noQuestions = false) => {
            if (state.explanation?.id === shown && state.explanation.retrying) change({ retrying: false });
            else if (state.explanation?.id === shown && state.explanation.status === 'arriving') change({ status: 'complete', ...(noQuestions ? { questionsEnded: true } : {}) });
        };
        /** The connection of the questions is over, and the explanation is not changed by it. */
        const endQuestions = () => {
            if (state.explanation?.id === shown && !state.explanation.retrying) change({ questionsEnded: true });
        };
        try {
            for await (const event of config.api.explain(body, mine.signal)) {
                if (!current()) return;
                const have = state.explanation;
                if (!have || have.id !== shown) return;
                if (event.type === 'plan') {
                    title = event.title;
                    planned = event.steps;
                    if (!have.retrying) change({ title, plan: planned });
                } else if (event.type === 'step') {
                    if (have.retrying) {
                        // the first step of the new explanation: it takes the place of the kept one, and the player starts it from its first sentence
                        if (event.index !== 0) continue;
                        shown = id;
                        update({ explanation: { id, title, plan: planned, steps: [event.step], questions: [], status: 'arriving', lit: '' } });
                    } else if (event.index === have.steps.length) {
                        // a step the writer sent twice, or out of order, is not told twice
                        change({ steps: [...have.steps, event.step] });
                    }
                } else if (event.type === 'question') {
                    // only for the explanation of this request, never for the one that is kept while asking again, and one for each step
                    const { index, question } = event;
                    if (have.retrying || shown !== id || !Number.isInteger(index) || index < 0 || index >= have.steps.length || !isStepQuestion(question) || have.questions[index]) continue;
                    const questions = Array.from({ length: Math.max(have.questions.length, index + 1) }, (_, i) => have.questions[i]);
                    questions[index] = question;
                    change({ questions });
                } else if (event.outcome === 'words' && (have.retrying || have.steps.length === 0)) {
                    controller = null;
                    update({ phase: 'chat', chatReason: 'better_chat', explanation: null });
                    return;
                } else {
                    // the request stays open for the questions: it is closed by leaving, closing, asking again or stopping
                    finishedTelling = true;
                    // none are asked for when the learner turned them off, or when the explanation is words only
                    finish(body.questions === false || event.outcome !== 'complete');
                }
            }
            if (!current()) return;
            controller = null;
            if (!finishedTelling) finish();
            // the connection ended: what did not come will not
            if (finishedTelling) endQuestions();
        } catch (error) {
            if (!current() || isAborted(error)) return; // stopped, or the page was left
            controller = null;
            if (finishedTelling) {
                // the explanation is whole: a connection that fails now only ends the questions
                endQuestions();
                return;
            }
            const failed = errorOf(error);
            if (state.explanation?.id === shown && state.explanation.retrying) {
                // the new try gave no step: the steps that were there stay, with the reason, and the learner may try again
                change({ retrying: false, retryError: failed });
                if (failed.code === 'no_provider') update({ providerReady: false });
                return;
            }
            if (state.explanation?.id === shown && state.explanation.steps.length > 0) {
                // what came is kept, and told to its end
                change({ status: 'lost', lostBecause: failed.code === 'invalid_output' ? 'checks' : 'provider' });
                return;
            }
            update({
                phase: failed.code === 'no_provider' ? 'noProvider' : phaseBefore === 'screen' ? 'screen' : 'choose',
                explanation: null,
                error: failed.code === 'no_provider' ? null : failed,
                providerReady: failed.code === 'no_provider' ? false : state.providerReady,
            });
        }
    }

    async function loadOverview(): Promise<void> {
        update({ load: state.load === 'ready' ? 'ready' : 'loading' });
        try {
            const overview = await config.api.overview();
            update({
                load: 'ready',
                available: overview.available,
                providerReady: overview.providerReady,
                existing: overview.board ?? state.board,
            });
        } catch {
            if (state.load !== 'ready') update({ load: 'error' });
        }
    }

    /** The answer so far as the two messages the Local Service keeps: the question, and the text that arrived. */
    const exchangeOf = (run: Asking, stopped: boolean, saved?: BoardMessage): BoardMessage[] => [
        { id: run.id, role: 'user', text: run.question, ...(run.partId ? { partId: run.partId } : {}), sentAt: run.sentAt },
        saved ?? {
            id: `${run.id}:answer`,
            role: 'tutor',
            text: run.text,
            ...(run.lit.length > 0 ? { lit: run.lit } : {}),
            ...(run.offersAnswer ? { offersAnswer: true } : {}),
            ...(stopped ? { stopped: true } : {}),
            sentAt: run.sentAt,
        },
    ];

    /**
     * Ends the answer being written at once and really stops the request (the Local Service stops the provider). The
     * text that had arrived stays in the conversation, marked stopped. With none, nothing is kept and the question goes
     * back to the box.
     */
    function stopAnswer(): void {
        const run = state.asking;
        if (!run) return;
        askController?.abort();
        askController = null;
        if (run.text.trim() && state.board) {
            snapshotWith({ messages: [...state.board.messages, ...exchangeOf(run, true)] });
            update({ asking: null });
        } else {
            update({ asking: null, ...giveBack(run.question, run.partId) });
            scheduleSave();
        }
    }

    /** The question comes back to the box, unless the learner has already typed another one there. */
    const giveBack = (question: string, partId: string | null): Partial<LessonBoardState> =>
        state.askDraft === '' ? { askDraft: question, askScope: partId, mode: 'question' } : {};

    /** One question: the answer streams in. Sending another stops this one first (F18). */
    async function ask(): Promise<void> {
        const board = state.board;
        const question = state.askDraft.trim();
        if (!board || state.phase !== 'board' || !question || isOverLimit(question, ASK_MAX_LENGTH)) return;
        if (state.asking) stopAnswer();

        const run: Asking = { id: newId(), question, partId: state.askScope, text: '', lit: [], offersAnswer: false, sentAt: now() };
        const mine = new AbortController();
        askController = mine;
        const current = () => askController === mine && !mine.signal.aborted;
        const facts = askFactsOf(
            board.view,
            boardStore?.getState() ?? { items: [], moved: {}, selectedId: null },
            run.partId,
        );
        update({ asking: run, askDraft: '', askScope: null, askError: null });
        scheduleSave();

        try {
            const body: AskBody = { id: run.id, question, ...(run.partId ? { partId: run.partId } : {}), facts };
            for await (const event of config.api.ask(body, mine.signal)) {
                if (!current()) return;
                const live = state.asking;
                if (!live) return;
                if (event.type === 'text') update({ asking: { ...live, text: live.text + event.text } });
                else if (event.type === 'light')
                    update({ asking: { ...live, lit: live.lit.includes(event.partId) ? live.lit : [...live.lit, event.partId] } });
                else if (event.type === 'offer') update({ asking: { ...live, offersAnswer: true } });
                else {
                    askController = null;
                    // the answer as the Local Service kept it, or what arrived when it did not say
                    if (state.board) snapshotWith({ messages: [...state.board.messages, ...exchangeOf(live, false, event.message)] });
                    update({ asking: null });
                    return;
                }
            }
        } catch (error) {
            if (!current() || isAborted(error)) return; // stopped, or the page was left
            askController = null;
            // a failed answer is never kept: the question is back in the box and the learner decides
            update({
                asking: null,
                askError: { ...errorOf(error), question },
                providerReady: errorOf(error).code === 'no_provider' ? false : state.providerReady,
                ...giveBack(question, run.partId),
            });
            scheduleSave();
        }
    }

    /** The objection screen, closed: a check against the lesson that is running stops. */
    function leaveObjection(): void {
        objectionController?.abort();
        objectionController = null;
        update({ objecting: false, objectionBusy: false, objectionError: null, ...(state.objectionResult ? { objectionResult: null, objectionDraft: '' } : {}) });
    }

    /** What the box was empty for: a correction can state the answer, so the Local Service sends it once the box is filled. */
    async function refreshObjections(): Promise<void> {
        const board = state.board;
        if (!board || !board.objections.some((o) => o.verdict !== 'supported' && !o.correction)) return;
        try {
            const overview = await config.api.overview();
            if (overview.board && state.board?.boardId === overview.board.boardId) {
                snapshotWith({ objections: overview.board.objections ?? state.board.objections });
            }
        } catch {
            // the correction shows after the next reload
        }
    }

    async function submitObjection(): Promise<void> {
        const board = state.board;
        const text = state.objectionDraft.trim();
        if (!board || !text || state.objectionBusy) return;
        objectionController?.abort();
        const mine = new AbortController();
        objectionController = mine;
        const id = newId();
        const sentAt = now();
        update({ objectionBusy: true, objectionError: null, objectionResult: null });
        try {
            const result = await config.api.object({ id, objection: text }, mine.signal);
            if (objectionController !== mine || mine.signal.aborted) return;
            objectionController = null;
            const stored = {
                id,
                text,
                verdict: result.verdict,
                reply: result.reply,
                quote: result.quote,
                at: result.at,
                correction: result.correction,
                afterAnswer: !!state.board?.answer,
                sentAt,
            };
            if (state.board) {
                snapshotWith({
                    objections: [...state.board.objections, stored],
                    doubted: state.board.doubted || result.verdict !== 'supported',
                });
            }
            update({ objectionBusy: false, objectionResult: result });
        } catch (error) {
            if (objectionController !== mine || mine.signal.aborted || isAborted(error)) return;
            objectionController = null;
            // nothing was counted: what the learner wrote stays, and they decide whether to try again
            update({ objectionBusy: false, objectionError: errorOf(error) });
        }
    }

    /** The stored board, as the learner left it: reopening it shows their typing and drawing, not the first copy. */
    function keepBoard() {
        if (!boardStore) return;
        snapshotWith({ draft: state.draft, askDraft: state.askDraft, learnerItems: boardStore.getState().toSaved() });
    }

    /** The learner leaves what is on screen: its requests stop, and a board is kept and what is not saved is sent. */
    async function leaveBoard(): Promise<void> {
        const wasBoard = state.phase === 'board';
        abortRequest();
        // an answer that is still coming is stopped and what arrived is kept; an objection that is running ends
        stopAnswer();
        objectionController?.abort();
        objectionController = null;
        if (!wasBoard) return;
        // kept at once, because the board can be reopened before the save returns
        keepBoard();
        await save();
        // the learner may have closed the screen while the save was still being sent
        if (state.phase === 'closed' && state.saveFailed) update({ unsavedOnClose: true });
    }

    const store = {
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        getState: () => state,
        /** The board's own store (items, moved parts, history), once a board is open. */
        getBoardStore: () => boardStore,

        /** Reads whether a board can be made here and the unfinished one. Safe to call on every visit. */
        load: loadOverview,

        /**
         * "I'm stuck here". `request` is what the screen starts from. With a board already stored the learner is
         * asked first (F8); with no provider set up the learner is told (F5 of the no-provider screen).
         */
        open(request: BoardRequest, pausedAt: number | null): void {
            if (state.phase === 'making') return;
            // the button stays in reach with a board open: that board is left as closing it would leave it
            if (state.phase === 'board') void leaveBoard();
            // and an explanation that is being told is stopped: nothing of it is kept
            if (state.phase === 'explaining') abortRequest();
            const phase: BoardPhase = state.existing ? 'exists' : state.providerReady ? 'choose' : 'noProvider';
            update({ request, pausedAt, phase, error: null, chatReason: null, replacing: false, explanation: null });
            if (state.load !== 'ready')
                void loadOverview().then(() => {
                    // the answer to "can a board be made" arrived after the button was pressed
                    if (state.phase === 'choose' || state.phase === 'noProvider' || state.phase === 'exists') {
                        update({ phase: state.existing ? 'exists' : state.providerReady ? 'choose' : 'noProvider' });
                    }
                });
        },

        /** The passage, label, kind and confusion change while the learner is choosing: they are kept for the next try. */
        setRequest(patch: Partial<BoardRequest>): void {
            if (!state.request) return;
            update({ request: { ...state.request, ...patch } });
        },

        /** F8, "Open the board": the stored board is shown as it was left. */
        openExisting(): void {
            const { existing } = state;
            if (!existing) return;
            // a board this page holds may have changes the Local Service does not have yet: a save failed or has not returned
            const unsent = existing.boardId === state.board?.boardId && currentPatch() !== null;
            openBoard(existing, unsent ? { items: savedItems, draft: savedDraft, askDraft: savedAskDraft, still: savedStill } : null);
        },

        /** F8, "Start a new one": the stored board is replaced when the new one is made, not before. */
        startNew(): void {
            update({ phase: state.providerReady ? 'choose' : 'noProvider', replacing: true });
        },

        /** One request to the provider. */
        make: () => make(),
        /** The trial: "Why it works" is explained step by step and told while it arrives (nothing is stored). */
        explain,
        /** The line of the lesson the sentence being told comes from, for the transcript to mark. */
        setExplainLit(at: string): void {
            if (!state.explanation || state.explanation.lit === at) return;
            update({ explanation: { ...state.explanation, lit: at } });
        },
        /** F6: the learner wants a board although the AI thinks a chat answer fits better. */
        makeAnyway: () => make({ makeAnyway: true }),
        /** F7: the learner says what is on the screen, or asks for words only. */
        answerScreen: (note: string) => make(note.trim() ? { screenNote: note.trim() } : { ignoreScreen: true }),

        /** Stops the request to the provider. The learner goes back to the choice, with what they typed. */
        cancel(): void {
            if (state.phase !== 'making') return;
            abortRequest();
            update({ phase: state.request ? 'choose' : 'closed', error: null });
        },

        /** "Stop" while the explanation has no step yet: the request to the provider stops, and the learner goes back to the choice. */
        stopExplaining(): void {
            if (state.phase !== 'explaining') return;
            abortRequest();
            update({ phase: state.request ? 'choose' : 'closed', explanation: null, error: null });
        },

        /** "Get a chat answer instead" while the board is being made: the request to the provider stops. */
        chatInstead(): void {
            if (state.phase !== 'making') return;
            abortRequest();
            update({ phase: 'chat', chatReason: 'term', error: null });
        },

        /** The learner left the board for the lesson: the board is kept, stored and paused. */
        async close(): Promise<void> {
            const wasBoard = state.phase === 'board';
            await leaveBoard();
            // what was typed while the save was being sent is kept too
            if (wasBoard) keepBoard();
            // changes the Local Service never got stay on this page only: the learner is told, and reopening sends them
            const unsaved = state.saveFailed;
            update({
                phase: 'closed',
                request: null,
                explanation: null,
                error: null,
                chatReason: null,
                checkError: null,
                checking: false,
                revealing: false,
                replacing: false,
                objecting: false,
                objectionBusy: false,
                objectionResult: null,
                objectionError: null,
                askError: null,
                ...(wasBoard || unsaved ? { unsavedOnClose: unsaved } : {}),
            });
        },

        /** Types in the answer box. A change is saved a moment later. */
        setDraft(text: string): void {
            if (state.phase !== 'board' || state.checking || state.board?.answer) return;
            update({ draft: clampTyped(text, state.draft, ANSWER_MAX_LENGTH), checkError: null });
            scheduleSave();
        },

        /** Text from speech goes after what is in the box it was recorded for. Nothing is sent. */
        appendSpoken(target: 'answer' | 'question', spoken: string): void {
            if (state.phase !== 'board') return;
            if (target === 'question') update({ askDraft: clampSpoken(appendSpoken(state.askDraft, spoken)), askError: null });
            else if (!state.checking && !state.board?.answer)
                update({ draft: clampSpoken(appendSpoken(state.draft, spoken)), checkError: null });
            else return;
            scheduleSave();
        },

        /** "Check": one request to the provider (two when its first reply fails the checks). */
        async check(): Promise<void> {
            const board = state.board;
            const answer = state.draft.trim();
            if (!board || board.answer || state.checking || !answer || isOverLimit(answer, ANSWER_MAX_LENGTH)) return;
            abortRequest();
            const mine = new AbortController();
            controller = mine;
            update({ checking: true, checkError: null });
            try {
                const result = await config.api.checkAnswer(answer, mine.signal);
                if (controller !== mine || mine.signal.aborted) return;
                controller = null;
                const stored: StoredAnswer = { text: answer, verdict: result.verdict, reply: result.reply };
                const answers = [...(state.board?.answers ?? []), stored];
                // the Local Service cleared its copy of the draft: the box keeps the text for the next try
                savedDraft = '';
                snapshotWith({ answers, answer: result.answer ?? state.board?.answer ?? null, draft: '' });
                update({ checking: false });
                if (result.answer) void refreshObjections();
                if (!result.answer) scheduleSave();
            } catch (error) {
                if (controller !== mine || mine.signal.aborted || isAborted(error)) return;
                controller = null;
                const failed = errorOf(error);
                const filled = error instanceof LessonBoardRequestError && error.errorCode === 'already_answered';
                if (filled) {
                    // the box was filled in another window: what the Local Service kept is shown
                    await loadOverview();
                    if (state.existing && state.board && state.existing.boardId === state.board.boardId)
                        update({ board: state.existing });
                    update({ checking: false });
                    return;
                }
                // nothing was counted: the typed answer stays, and the learner decides whether to try again
                update({
                    checking: false,
                    checkError: failed,
                    providerReady: failed.code === 'no_provider' ? false : state.providerReady,
                });
            }
        },

        /** Stops a check that is running. The typed answer stays. */
        cancelCheck(): void {
            if (!state.checking) return;
            abortRequest();
            update({ checking: false });
        },

        /** F17, "Show the answer": no request to the provider. */
        async reveal(): Promise<void> {
            if (!state.board || state.board.answer || state.revealing) return;
            // a check that is running is stopped: its verdict would arrive after the answer is shown, and the learner asked to see it
            if (state.checking) {
                abortRequest();
                update({ checking: false });
            }
            update({ revealing: true, checkError: null });
            try {
                const { answer } = await config.api.reveal();
                snapshotWith({ shown: true, answer });
                update({ revealing: false });
                void refreshObjections();
            } catch (error) {
                update({ revealing: false, checkError: errorOf(error) });
            }
        },

        /** The learner goes to the question box. With a part, the question is about it. What they typed in each box stays. */
        openAsk(partId?: string): void {
            if (state.phase !== 'board') return;
            update({ mode: 'question', objecting: false, ...(partId !== undefined ? { askScope: partId } : {}) });
        },

        /** Back to the answer box. An answer that is still coming goes on. The notice of a failed answer belongs to the question box, so it goes; the question stays in its box. */
        backToAnswer(): void {
            update({ mode: 'answer', askError: null, focusAnswer: true });
        },

        /** The answer box took the focus the learner's way back asked for. */
        answerFocused(): void {
            if (state.focusAnswer) update({ focusAnswer: false });
        },

        /** Types in the question box. A change is saved a moment later. */
        setAskDraft(text: string): void {
            if (state.phase !== 'board') return;
            update({ askDraft: clampTyped(text, state.askDraft, ASK_MAX_LENGTH), askError: null });
            scheduleSave();
        },

        /** The question is about the whole board again. */
        clearAskScope(): void {
            update({ askScope: null });
        },

        /** Sends the question: one request to the provider. */
        ask,

        /** Stop, Esc: the answer ends at once. */
        stopAnswer,

        /** "I disagree", before or after answering. */
        openObjection(): void {
            if (state.phase !== 'board' || state.objecting) return;
            update({ objecting: true, objectionError: null, objectionResult: null });
        },
        setObjectionDraft(text: string): void {
            if (!state.objecting || state.objectionBusy) return;
            update({ objectionDraft: clampObjection(text), objectionError: null });
        },
        /** "Check against the lesson": one request to the provider. */
        submitObjection,
        /** "Back to the board" / "Keep going with this note". */
        closeObjection: leaveObjection,
        /** "I still disagree, close it": kept with the board (F24: no review card), and the board closes. */
        async stillDisagree(): Promise<void> {
            if (!state.board) return;
            snapshotWith({ stillDisagrees: true });
            await store.close();
        },

        /** Sends what changed now: the board is closing, or the learner leaves the page. */
        flush: save,

        /** "Start new" after the stored board was removed in Settings or by hand: forgets it here too. */
        async discard(): Promise<void> {
            await config.api.remove();
            abortRequest();
            askController?.abort();
            askController = null;
            objectionController?.abort();
            objectionController = null;
            unsubscribeBoard?.();
            unsubscribeBoard = null;
            boardStore = null;
            update({ board: null, existing: null, phase: 'closed', draft: '', request: null, asking: null, askDraft: '', askScope: null, objecting: false, objectionDraft: '', objectionResult: null });
        },

        /** The page is leaving: a request to the provider ends and nothing more is sent. The store can be used again. */
        stop(): void {
            if (saveTimer) clearTimeout(saveTimer);
            saveTimer = null;
            abortRequest();
            // a new try that was running ends with it: the steps that are kept must not wait for it
            if (state.explanation?.retrying) update({ explanation: { ...state.explanation, retrying: false } });
            // leaving the page ends an answer that is coming, and what arrived is kept
            stopAnswer();
            objectionController?.abort();
            objectionController = null;
            update({ objectionBusy: false });
        },

        dispose(): void {
            disposed = true;
            if (saveTimer) clearTimeout(saveTimer);
            abortRequest();
            askController?.abort();
            objectionController?.abort();
            unsubscribeBoard?.();
            listeners.clear();
        },
    };
    return store;
}

export type LessonBoardStore = ReturnType<typeof createLessonBoardStore>;
