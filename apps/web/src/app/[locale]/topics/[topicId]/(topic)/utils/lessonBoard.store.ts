import { createBoardStore, type BoardStore } from '@/components/whiteboard/boardStore';
import { SERVER_ERROR_CODES, type GenerateErrorCode } from '@/hooks/generate/generateStream';
import {
    LessonBoardRequestError,
    type AnswerResult,
    type AnswerReveal,
    type BoardKind,
    type BoardLanguage,
    type BoardOverview,
    type BoardSnapshot,
    type ChatReason,
    type MakeBoardBody,
    type MakeOutcome,
    type SaveBoardBody,
    type StoredAnswer,
} from '../types/lessonBoard.type';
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

export interface LessonBoardState {
    load: 'idle' | 'loading' | 'ready' | 'error';
    available: boolean;
    providerReady: boolean;
    /** The unfinished board stored for the lesson, if any. */
    existing: BoardSnapshot | null;
    phase: BoardPhase;
    request: BoardRequest | null;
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
}

export interface LessonBoardApi {
    overview(): Promise<BoardOverview>;
    make(body: MakeBoardBody, signal: AbortSignal): Promise<MakeOutcome>;
    save(body: SaveBoardBody): Promise<unknown>;
    checkAnswer(answer: string, signal: AbortSignal): Promise<AnswerResult>;
    reveal(): Promise<{ answer: AnswerReveal }>;
    remove(): Promise<void>;
}

export interface LessonBoardStoreConfig {
    api: LessonBoardApi;
    language: () => BoardLanguage;
    /** How long after the last change a save is sent. */
    saveDelayMs?: number;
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

export const clampAnswer = (text: string) => Array.from(text).slice(0, ANSWER_MAX_LENGTH).join('');

export function createLessonBoardStore(config: LessonBoardStoreConfig) {
    const saveDelay = config.saveDelayMs ?? 1000;
    let state = INITIAL;
    let boardStore: BoardStore | null = null;
    let unsubscribeBoard: (() => void) | null = null;
    let controller: AbortController | null = null;
    let saveTimer: ReturnType<typeof setTimeout> | null = null;
    /** What the last save sent, to send only changes. */
    let savedItems = '';
    let savedDraft = '';
    /** What the Local Service holds, kept when the board closes with changes that were not sent. */
    let storedBase: { items: string; draft: string } | null = null;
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
    function openBoard(board: BoardSnapshot, unsentSince: { items: string; draft: string } | null = null) {
        unsubscribeBoard?.();
        boardStore = createBoardStore({ saved: board.learnerItems });
        // a board reopened with changes the Local Service never got is compared with what it holds, so they are sent
        savedItems = unsentSince?.items ?? JSON.stringify(boardStore.getState().toSaved());
        savedDraft = unsentSince?.draft ?? board.draft;
        storedBase = null;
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
            saveFailed: unsentSince !== null,
            unsavedOnClose: false,
            error: null,
            replacing: false,
        });
        if (unsentSince) scheduleSave();
    }

    function currentPatch(): SaveBoardBody | null {
        if (!boardStore || !state.board) return null;
        const patch: SaveBoardBody = {};
        const items = boardStore.getState().toSaved();
        if (JSON.stringify(items) !== savedItems) patch.learnerItems = items;
        if (state.draft !== savedDraft) patch.draft = state.draft;
        return patch.learnerItems || patch.draft !== undefined ? patch : null;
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

    return {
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
            const phase: BoardPhase = state.existing ? 'exists' : state.providerReady ? 'choose' : 'noProvider';
            update({ request, pausedAt, phase, error: null, chatReason: null, replacing: false });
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
            if (state.existing) openBoard(state.existing, storedBase);
        },

        /** F8, "Start a new one": the stored board is replaced when the new one is made, not before. */
        startNew(): void {
            update({ phase: state.providerReady ? 'choose' : 'noProvider', replacing: true });
        },

        /** One request to the provider. */
        make: () => make(),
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

        /** "Get a chat answer instead" while the board is being made: the request to the provider stops. */
        chatInstead(): void {
            if (state.phase !== 'making') return;
            abortRequest();
            update({ phase: 'chat', chatReason: 'term', error: null });
        },

        /** The learner left the board for the lesson: the board is kept, stored and paused. */
        async close(): Promise<void> {
            const wasBoard = state.phase === 'board';
            abortRequest();
            if (wasBoard) await save();
            // changes the Local Service never got stay on this page only: the learner is told, and reopening sends them
            const unsaved = wasBoard && state.saveFailed;
            if (unsaved) storedBase = { items: savedItems, draft: savedDraft };
            // the stored board, as the learner left it: reopening it shows their typing and drawing, not the first copy
            const left =
                wasBoard && state.board && boardStore
                    ? { ...state.board, draft: state.draft, learnerItems: boardStore.getState().toSaved() }
                    : null;
            update({
                ...(left ? { board: left, existing: left } : {}),
                phase: 'closed',
                request: null,
                error: null,
                chatReason: null,
                checkError: null,
                checking: false,
                revealing: false,
                replacing: false,
                ...(wasBoard ? { unsavedOnClose: unsaved } : {}),
            });
        },

        /** Types in the answer box. A change is saved a moment later. */
        setDraft(text: string): void {
            if (state.phase !== 'board' || state.checking || state.board?.answer) return;
            update({ draft: clampAnswer(text), checkError: null });
            scheduleSave();
        },

        /** "Check": one request to the provider (two when its first reply fails the checks). */
        async check(): Promise<void> {
            const board = state.board;
            const answer = state.draft.trim();
            if (!board || board.answer || state.checking || !answer) return;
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
            } catch (error) {
                update({ revealing: false, checkError: errorOf(error) });
            }
        },

        /** Sends what changed now: the board is closing, or the learner leaves the page. */
        flush: save,

        /** "Start new" after the stored board was removed in Settings or by hand: forgets it here too. */
        async discard(): Promise<void> {
            await config.api.remove();
            abortRequest();
            unsubscribeBoard?.();
            unsubscribeBoard = null;
            boardStore = null;
            update({ board: null, existing: null, phase: 'closed', draft: '', request: null });
        },

        /** The page is leaving: a request to the provider ends and nothing more is sent. The store can be used again. */
        stop(): void {
            if (saveTimer) clearTimeout(saveTimer);
            saveTimer = null;
            abortRequest();
        },

        dispose(): void {
            disposed = true;
            if (saveTimer) clearTimeout(saveTimer);
            abortRequest();
            unsubscribeBoard?.();
            listeners.clear();
        },
    };
}

export type LessonBoardStore = ReturnType<typeof createLessonBoardStore>;
