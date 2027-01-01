import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    LessonBoardRequestError,
    type AnswerResult,
    type BoardOverview,
    type BoardSnapshot,
    type MakeOutcome,
    type AskEvent,
    type ExplainEvent,
    type ObjectionResult,
} from '../../types/lessonBoard.type';
import { createLessonBoardStore, type BoardRequest, type LessonBoardApi } from '../lessonBoard.store';

const view = {
    shape: 'map' as const,
    question: 'How does Spark run a job?',
    parts: [
        { id: 'a', title: 'Driver', note: '', source: 'lesson' as const, at: '12:10' },
        { id: 'b', title: '?', note: '', source: 'lesson' as const, at: '' },
    ],
    links: [{ from: 'a', to: 'b', label: 'asks' }],
    slotPartId: 'b',
};

const snapshot = (over: Partial<BoardSnapshot> = {}): BoardSnapshot => ({
    boardId: 1,
    passage: { kind: 'video', start: 730, end: 795 },
    kind: 'auto',
    confusion: '',
    language: 'en',
    view,
    learnerItems: null,
    draft: '',
    answers: [],
    shown: false,
    answer: null,
    messages: [],
    askDraft: '',
    objections: [],
    doubted: false,
    stillDisagrees: false,
    step: 'board',
    updatedAt: '2026-12-28T10:00:00.000Z',
    ...over,
});

const reveal = {
    title: 'Cluster manager',
    idea: ['It gives out machines.'],
    at: '12:38',
    quote: 'the cluster manager gives out machines',
};

const request: BoardRequest = {
    passage: { kind: 'video', start: 730, end: 795 },
    label: '12:10 to 13:15',
    words: 60,
    kind: 'auto',
    confusion: '',
    screenNote: '',
};

/** A call that finishes when the test says so. */
function later<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

async function* events(list: AskEvent[]): AsyncGenerator<AskEvent> {
    for (const event of list) yield event;
}

async function* explained(list: ExplainEvent[]): AsyncGenerator<ExplainEvent> {
    for (const event of list) yield event;
}

function setup(overview: Partial<BoardOverview> = {}) {
    const api = {
        overview: vi.fn<LessonBoardApi['overview']>(async () => ({
            available: true,
            sourceKind: 'video',
            providerReady: true,
            board: null,
            ...overview,
        })),
        make: vi.fn<LessonBoardApi['make']>(async () => ({ outcome: 'board', board: snapshot() }) as MakeOutcome),
        save: vi.fn<LessonBoardApi['save']>(async () => ({ updatedAt: 'x' })),
        checkAnswer: vi.fn<LessonBoardApi['checkAnswer']>(
            async () => ({ verdict: 'not_yet', reply: 'Not quite.', tries: 1, answer: null }) as AnswerResult,
        ),
        reveal: vi.fn<LessonBoardApi['reveal']>(async () => ({ answer: reveal })),
        ask: vi.fn<LessonBoardApi['ask']>(() => events([])),
        explain: vi.fn<LessonBoardApi['explain']>(() => explained([])),
        object: vi.fn<LessonBoardApi['object']>(async () => ({ verdict: 'supported', reply: 'The lesson says so.', quote: 'q', at: '12:38', correction: '' }) as ObjectionResult),
        remove: vi.fn<LessonBoardApi['remove']>(async () => undefined),
    };
    const store = createLessonBoardStore({ api, language: () => 'en', saveDelayMs: 1000 });
    return { api, store };
}

/** Opens the screen the way the button does, and lets the first read finish. */
async function opened(overview: Partial<BoardOverview> = {}) {
    const made = setup(overview);
    await made.store.load();
    made.store.open(request, 795);
    return made;
}

async function withBoard(over: Partial<BoardSnapshot> = {}) {
    const made = await opened();
    made.api.make.mockResolvedValueOnce({ outcome: 'board', board: snapshot(over) });
    await made.store.make();
    return made;
}

beforeEach(() => {
    vi.useFakeTimers();
});
afterEach(() => {
    vi.useRealTimers();
});

describe('opening the screen', () => {
    it('shows the choice when a board can be made', async () => {
        const { store } = await opened();
        expect(store.getState().phase).toBe('choose');
        expect(store.getState().pausedAt).toBe(795);
    });

    it('asks first when the lesson already has a board (F8), and opens it as it was left', async () => {
        const { store } = await opened({ board: snapshot({ draft: 'the driver' }) });
        expect(store.getState().phase).toBe('exists');
        store.openExisting();
        expect(store.getState().phase).toBe('board');
        expect(store.getState().draft).toBe('the driver');
    });

    it('tells the learner when no provider is set up, and keeps their place', async () => {
        const { store } = await opened({ providerReady: false });
        expect(store.getState().phase).toBe('noProvider');
        expect(store.getState().request?.label).toBe('12:10 to 13:15');
    });

    it('waits for the first read when the button was pressed before it arrived', async () => {
        const { store, api } = setup({ board: snapshot() });
        store.open(request, 10);
        await vi.advanceTimersByTimeAsync(0);
        expect(api.overview).toHaveBeenCalledTimes(1);
        expect(store.getState().phase).toBe('exists');
    });
});

describe('making a board', () => {
    it('sends the request once, and opens the board it gets', async () => {
        const { store, api } = await opened();
        store.setRequest({ kind: 'why', confusion: '  why is it slow?  ' });
        await store.make();
        expect(api.make).toHaveBeenCalledTimes(1);
        expect(api.make.mock.calls[0][0]).toMatchObject({
            kind: 'why',
            confusion: 'why is it slow?',
            language: 'en',
            passage: request.passage,
        });
        expect(api.make.mock.calls[0][0].replace).toBeUndefined();
        expect(store.getState().phase).toBe('board');
        expect(store.getBoardStore()).not.toBeNull();
    });

    it('goes to the lesson chat when the AI says so, and makes the board anyway only when asked (F6)', async () => {
        const { store, api } = await opened();
        api.make.mockResolvedValueOnce({ outcome: 'chat', reason: 'better_chat' });
        await store.make();
        expect(store.getState()).toMatchObject({ phase: 'chat', chatReason: 'better_chat' });
        await store.makeAnyway();
        expect(api.make.mock.calls[1][0].makeAnyway).toBe(true);
        expect(store.getState().phase).toBe('board');
    });

    it('asks what is on the screen (F7), and sends words only when the learner says so', async () => {
        const { store, api } = await opened();
        api.make.mockResolvedValueOnce({ outcome: 'needs_screen' });
        await store.make();
        expect(store.getState().phase).toBe('screen');
        await store.answerScreen('a diagram of the driver and workers');
        expect(api.make.mock.calls[1][0].screenNote).toBe('a diagram of the driver and workers');

        api.make.mockResolvedValueOnce({ outcome: 'needs_screen' });
        await store.close();
        store.open(request, 1);
        await store.make();
        await store.answerScreen('   ');
        expect(api.make.mock.calls.at(-1)![0].ignoreScreen).toBe(true);
    });

    it('answers "A term" in the lesson chat with no request here (F5)', async () => {
        const { store, api } = await opened();
        store.setRequest({ kind: 'term' });
        await store.make();
        expect(api.make).not.toHaveBeenCalled();
        expect(store.getState()).toMatchObject({ phase: 'chat', chatReason: 'term' });
    });

    it('goes back to the choice when the request fails, keeps what was typed and never tries again by itself', async () => {
        const { store, api } = await opened();
        store.setRequest({ confusion: 'I do not get it' });
        api.make.mockRejectedValueOnce(new LessonBoardRequestError('The provider is busy', 503, 'provider_error'));
        await store.make();
        await vi.advanceTimersByTimeAsync(60_000);
        expect(api.make).toHaveBeenCalledTimes(1);
        expect(store.getState()).toMatchObject({
            phase: 'choose',
            error: { code: 'provider_error' },
            request: { confusion: 'I do not get it' },
        });
    });

    it('shows the no-provider screen when the Local Service says no provider is set up', async () => {
        const { store, api } = await opened();
        api.make.mockRejectedValueOnce(new LessonBoardRequestError('No AI provider is set up', 422, 'no_provider'));
        await store.make();
        expect(store.getState().phase).toBe('noProvider');
        expect(store.getState().providerReady).toBe(false);
    });

    it('cancelling stops the request, and an answer that arrives later is ignored', async () => {
        const { store, api } = await opened();
        const pending = later<MakeOutcome>();
        let signal!: AbortSignal;
        api.make.mockImplementationOnce((_body, s) => {
            signal = s;
            return pending.promise;
        });
        const running = store.make();
        expect(store.getState().phase).toBe('making');
        store.cancel();
        expect(signal.aborted).toBe(true);
        expect(store.getState().phase).toBe('choose');
        pending.resolve({ outcome: 'board', board: snapshot() });
        await running;
        expect(store.getState().phase).toBe('choose');
        expect(store.getBoardStore()).toBeNull();
    });

    it('stops the request and answers in the lesson chat when the learner asks for that while it is made', async () => {
        const { store, api } = await opened();
        const pending = later<MakeOutcome>();
        let signal!: AbortSignal;
        api.make.mockImplementationOnce((_body, s) => {
            signal = s;
            return pending.promise;
        });
        const running = store.make();
        store.chatInstead();
        expect(signal.aborted).toBe(true);
        expect(store.getState().phase).toBe('chat');
        pending.resolve({ outcome: 'board', board: snapshot() });
        await running;
        expect(store.getState().phase).toBe('chat');
    });

    it('replaces the stored board only when the new one is asked for (F8, "Start a new one")', async () => {
        const { store, api } = await opened({ board: snapshot() });
        store.startNew();
        expect(api.make).not.toHaveBeenCalled();
        await store.make();
        expect(api.make.mock.calls[0][0].replace).toBe(true);
    });

    it('ignores a second press while the first request runs', async () => {
        const { store, api } = await opened();
        const pending = later<MakeOutcome>();
        api.make.mockImplementationOnce(() => pending.promise);
        const first = store.make();
        await store.make();
        expect(api.make).toHaveBeenCalledTimes(1);
        pending.resolve({ outcome: 'board', board: snapshot() });
        await first;
    });
});

describe('what the learner types and draws is saved (F14)', () => {
    it('saves the typed answer a second after the last key, as one request', async () => {
        const { store, api } = await withBoard();
        store.setDraft('the dri');
        store.setDraft('the driver');
        await vi.advanceTimersByTimeAsync(999);
        expect(api.save).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(2);
        expect(api.save).toHaveBeenCalledTimes(1);
        expect(api.save).toHaveBeenCalledWith({ draft: 'the driver' });
    });

    it('keeps the answer when a save fails, and sends it again with the next change', async () => {
        const { store, api } = await withBoard();
        api.save.mockRejectedValueOnce(new Error('offline'));
        store.setDraft('the driver');
        await vi.advanceTimersByTimeAsync(1100);
        expect(store.getState().saveFailed).toBe(true);
        expect(store.getState().draft).toBe('the driver');
        store.setDraft('the driver asks');
        await vi.advanceTimersByTimeAsync(1100);
        expect(api.save).toHaveBeenLastCalledWith({ draft: 'the driver asks' });
        expect(store.getState().saveFailed).toBe(false);
    });

    it("saves the learner's items when they change, and not when only the tool or selection does", async () => {
        const { store, api } = await withBoard();
        const board = store.getBoardStore()!;
        board.getState().setTool('text');
        board.getState().select('a');
        await vi.advanceTimersByTimeAsync(1500);
        expect(api.save).not.toHaveBeenCalled();
        board.getState().addItem({ kind: 'rect', color: 'ink', x: 0, y: 0, w: 10, h: 10 });
        await vi.advanceTimersByTimeAsync(1100);
        expect(api.save).toHaveBeenCalledTimes(1);
        expect(api.save.mock.calls[0][0].learnerItems?.items).toHaveLength(1);
    });

    it('sends what is not saved yet when the board is closed, and keeps the board for the next visit', async () => {
        const { store, api } = await withBoard();
        store.setDraft('half an ans');
        await store.close();
        expect(api.save).toHaveBeenCalledWith({ draft: 'half an ans' });
        expect(store.getState().phase).toBe('closed');
        store.open(request, 800);
        expect(store.getState().phase).toBe('exists');
        store.openExisting();
        expect(store.getState().draft).toBe('half an ans');
    });

    it('takes no more than 200 characters', async () => {
        const { store } = await withBoard();
        store.setDraft('x'.repeat(300));
        expect(Array.from(store.getState().draft)).toHaveLength(200);
    });
});

describe('a board closed with changes that could not be saved', () => {
    const rect = { kind: 'rect' as const, color: 'ink' as const, x: 0, y: 0, w: 10, h: 10 };

    async function closedUnsaved() {
        const made = await withBoard();
        made.store.getBoardStore()!.getState().addItem(rect);
        made.store.setDraft('the driver asks');
        made.api.save.mockRejectedValue(new Error('offline'));
        await made.store.close();
        return made;
    }

    it('says so after the panel is closed', async () => {
        const { store } = await closedUnsaved();
        expect(store.getState()).toMatchObject({ phase: 'closed', unsavedOnClose: true });
    });

    it('says nothing when everything was saved', async () => {
        const { store } = await withBoard();
        store.getBoardStore()!.getState().addItem(rect);
        await store.close();
        expect(store.getState().unsavedOnClose).toBe(false);
    });

    it('knows the reopened board still has them, sends them, and stops saying so once they are sent', async () => {
        const { store, api } = await closedUnsaved();
        api.save.mockReset();
        api.save.mockResolvedValue({ updatedAt: 'x' });

        store.open(request, 800);
        store.openExisting();
        expect(store.getState().saveFailed).toBe(true);
        await vi.advanceTimersByTimeAsync(1100);

        expect(api.save).toHaveBeenCalledTimes(1);
        const sent = api.save.mock.calls[0][0];
        expect(sent.learnerItems?.items).toHaveLength(1);
        expect(sent.draft).toBe('the driver asks');
        expect(store.getState()).toMatchObject({ saveFailed: false, unsavedOnClose: false });
    });

    it('sends them again when the board is closed once more after a failed retry', async () => {
        const { store, api } = await closedUnsaved();
        store.open(request, 800);
        store.openExisting();
        api.save.mockReset();
        api.save.mockResolvedValue({ updatedAt: 'x' });
        await store.close();
        expect(api.save).toHaveBeenCalledTimes(1);
        expect(api.save.mock.calls[0][0].draft).toBe('the driver asks');
        expect(store.getState().unsavedOnClose).toBe(false);
    });
});

describe('"I\'m stuck here" pressed with the board open', () => {
    const rect = { kind: 'rect' as const, color: 'ink' as const, x: 0, y: 0, w: 10, h: 10 };

    /** A board with an answer typed and a shape drawn, not yet saved, and the button pressed again. */
    async function pressedAgain(save?: LessonBoardApi['save']) {
        const made = await withBoard();
        if (save) made.api.save.mockImplementation(save);
        made.store.setDraft('the driver asks');
        made.store.getBoardStore()!.getState().addItem(rect);
        made.store.open(request, 800);
        return made;
    }

    const onTheBoard = (store: ReturnType<typeof setup>['store']) => ({
        phase: store.getState().phase,
        draft: store.getState().draft,
        items: store.getBoardStore()!.getState().toSaved().items.length,
    });

    it('keeps what was typed and drawn when the learner continues the board, and saves it at once', async () => {
        const { store, api } = await pressedAgain();
        expect(store.getState().phase).toBe('exists');
        expect(api.save).toHaveBeenCalledTimes(1);
        expect(api.save.mock.calls[0][0].draft).toBe('the driver asks');
        expect(api.save.mock.calls[0][0].learnerItems?.items).toHaveLength(1);
        store.openExisting();
        expect(onTheBoard(store)).toEqual({ phase: 'board', draft: 'the driver asks', items: 1 });
        await vi.advanceTimersByTimeAsync(1100);
        expect(api.save).toHaveBeenCalledTimes(1);
        expect(store.getState().saveFailed).toBe(false);
    });

    it('keeps it when the learner cancels and opens the board again later', async () => {
        const { store } = await pressedAgain();
        await store.close();
        store.open(request, 805);
        store.openExisting();
        expect(onTheBoard(store)).toEqual({ phase: 'board', draft: 'the driver asks', items: 1 });
    });

    it('sends it again when the board is continued before that save has failed', async () => {
        const pending = later<unknown>();
        const { store, api } = await pressedAgain(() => pending.promise);
        store.openExisting();
        api.save.mockReset();
        api.save.mockResolvedValue({ updatedAt: 'x' });
        pending.reject(new Error('offline'));
        await vi.advanceTimersByTimeAsync(1100);
        expect(api.save).toHaveBeenCalledTimes(1);
        expect(api.save.mock.calls[0][0].draft).toBe('the driver asks');
        expect(api.save.mock.calls[0][0].learnerItems?.items).toHaveLength(1);
    });

    it('says the changes are not saved when the learner then cancels', async () => {
        const { store } = await pressedAgain(async () => {
            throw new Error('offline');
        });
        await vi.advanceTimersByTimeAsync(0);
        await store.close();
        expect(store.getState()).toMatchObject({ phase: 'closed', unsavedOnClose: true });
    });

    it('says so too when the save fails after the learner has cancelled', async () => {
        const pending = later<unknown>();
        const { store } = await pressedAgain(() => pending.promise);
        await store.close();
        pending.reject(new Error('offline'));
        await vi.advanceTimersByTimeAsync(0);
        expect(store.getState()).toMatchObject({ phase: 'closed', unsavedOnClose: true });
    });

    it('stops a running check, as closing the board does, and keeps the typed answer', async () => {
        const { store, api } = await withBoard();
        const pending = later<AnswerResult>();
        let signal!: AbortSignal;
        api.checkAnswer.mockImplementationOnce((_a, s) => {
            signal = s;
            return pending.promise;
        });
        store.setDraft('the driver');
        const running = store.check();
        store.open(request, 800);
        expect(signal.aborted).toBe(true);
        pending.resolve({ verdict: 'not_yet', reply: 'Not quite.', tries: 1, answer: null });
        await running;
        store.openExisting();
        expect(store.getState()).toMatchObject({ phase: 'board', draft: 'the driver', checking: false });
    });
});

describe('checking the answer', () => {
    it('keeps the typed answer, and counts nothing, when the check fails', async () => {
        const { store, api } = await withBoard();
        store.setDraft('the driver');
        api.checkAnswer.mockRejectedValueOnce(
            new LessonBoardRequestError('The provider did not answer', 502, 'provider_error'),
        );
        await store.check();
        const s = store.getState();
        expect(s.draft).toBe('the driver');
        expect(s.checking).toBe(false);
        expect(s.checkError?.code).toBe('provider_error');
        expect(s.board?.answers).toHaveLength(0);
        // not sent again by itself
        await vi.advanceTimersByTimeAsync(60_000);
        expect(api.checkAnswer).toHaveBeenCalledTimes(1);
    });

    it('keeps the answer in the box after a try that is not right, and counts the try', async () => {
        const { store } = await withBoard();
        store.setDraft('the worker');
        await store.check();
        const s = store.getState();
        expect(s.board?.answers).toEqual([{ text: 'the worker', verdict: 'not_yet', reply: 'Not quite.' }]);
        expect(s.draft).toBe('the worker');
        expect(s.board?.answer).toBeNull();
    });

    it('fills the box on a right answer, and the box takes no more typing', async () => {
        const { store, api } = await withBoard();
        api.checkAnswer.mockResolvedValueOnce({ verdict: 'right', reply: 'Yes.', tries: 1, answer: reveal });
        store.setDraft('the cluster manager');
        await store.check();
        expect(store.getState().board?.answer).toEqual(reveal);
        store.setDraft('something else');
        expect(store.getState().draft).toBe('the cluster manager');
    });

    it('does not send an empty answer, nor two at once', async () => {
        const { store, api } = await withBoard();
        await store.check();
        expect(api.checkAnswer).not.toHaveBeenCalled();
        const pending = later<AnswerResult>();
        api.checkAnswer.mockImplementationOnce(() => pending.promise);
        store.setDraft('the driver');
        const first = store.check();
        await store.check();
        expect(api.checkAnswer).toHaveBeenCalledTimes(1);
        pending.resolve({ verdict: 'partly', reply: null, tries: 1, answer: null });
        await first;
        expect(store.getState().board?.answers[0].reply).toBeNull();
    });

    it('stops the request to the provider when the board is closed, and keeps the typed answer', async () => {
        const { store, api } = await withBoard();
        const pending = later<AnswerResult>();
        let signal!: AbortSignal;
        api.checkAnswer.mockImplementationOnce((_a, s) => {
            signal = s;
            return pending.promise;
        });
        store.setDraft('the driver');
        const running = store.check();
        await store.close();
        expect(signal.aborted).toBe(true);
        pending.resolve({ verdict: 'right', reply: 'Yes.', tries: 1, answer: reveal });
        await running;
        expect(store.getState().board?.answer).toBeNull();
        expect(store.getState().draft).toBe('the driver');
    });

    it('stops a running check on cancel, with the typed answer kept', async () => {
        const { store, api } = await withBoard();
        const pending = later<AnswerResult>();
        let signal!: AbortSignal;
        api.checkAnswer.mockImplementationOnce((_a, s) => {
            signal = s;
            return pending.promise;
        });
        store.setDraft('the driver');
        void store.check();
        store.cancelCheck();
        expect(signal.aborted).toBe(true);
        expect(store.getState()).toMatchObject({ checking: false, draft: 'the driver' });
    });
});

describe('Show the answer (F17)', () => {
    it('fills the box with no request to the provider', async () => {
        const { store, api } = await withBoard();
        await store.reveal();
        expect(api.reveal).toHaveBeenCalledTimes(1);
        expect(api.checkAnswer).not.toHaveBeenCalled();
        expect(store.getState().board).toMatchObject({ shown: true, answer: reveal });
    });

    it('keeps the typed answer and says so when it fails', async () => {
        const { store, api } = await withBoard();
        store.setDraft('the driver');
        api.reveal.mockRejectedValueOnce(new LessonBoardRequestError('The Local Service did not answer'));
        await store.reveal();
        expect(store.getState().board?.answer).toBeNull();
        expect(store.getState().draft).toBe('the driver');
        expect(store.getState().checkError).not.toBeNull();
    });
});

describe('Show the answer while a check runs', () => {
    async function checking() {
        const made = await withBoard();
        const pending = later<AnswerResult>();
        let signal!: AbortSignal;
        made.api.checkAnswer.mockImplementationOnce((_a, s) => {
            signal = s;
            return pending.promise;
        });
        made.store.setDraft('it sends tasks');
        void made.store.check();
        return { ...made, pending, signal: () => signal };
    }

    it('stops the check, and the answer stays shown when the late verdict arrives', async () => {
        const { store, pending, signal } = await checking();

        await store.reveal();
        pending.resolve({ verdict: 'not_yet', reply: 'Not quite.', tries: 1, answer: null });
        await vi.advanceTimersByTimeAsync(0);

        expect(signal().aborted).toBe(true);
        expect(store.getState()).toMatchObject({ checking: false, board: { shown: true, answer: reveal } });
        expect(store.getState().board?.answers).toEqual([]);
    });
});

describe('leaving the lesson', () => {
    it('stops a request that is running and never opens a board after the store is gone', async () => {
        const { store, api } = await opened();
        const pending = later<MakeOutcome>();
        let signal!: AbortSignal;
        api.make.mockImplementationOnce((_b, s) => {
            signal = s;
            return pending.promise;
        });
        const running = store.make();
        store.dispose();
        expect(signal.aborted).toBe(true);
        pending.resolve({ outcome: 'board', board: snapshot() });
        await running;
        expect(store.getState().phase).toBe('making');
    });
});

describe('spoken text (voice input)', () => {
    it('goes after what is typed, is saved, and is not sent', async () => {
        const { store, api } = await withBoard({ draft: 'Because' });
        store.appendSpoken('answer', ' the body remembers ');
        expect(store.getState().draft).toBe('Because the body remembers');
        await vi.advanceTimersByTimeAsync(1000);
        expect(api.save).toHaveBeenCalledWith(expect.objectContaining({ draft: 'Because the body remembers' }));
        expect(api.checkAnswer).not.toHaveBeenCalled();
        expect(api.ask).not.toHaveBeenCalled();
    });

    it('is kept whole over the limit, with checking off until it is shortened', async () => {
        const { store, api } = await withBoard();
        const long = 'a'.repeat(250);
        store.appendSpoken('answer', long);
        expect(store.getState().draft).toBe(long);
        await store.check();
        expect(api.checkAnswer).not.toHaveBeenCalled();

        // it cannot be typed longer, and it can be shortened a letter at a time
        store.setDraft(`${long}b`);
        expect(store.getState().draft).toBe(long);
        store.setDraft(long.slice(1));
        expect(store.getState().draft).toHaveLength(249);
        store.setDraft('the memory cells');
        await store.check();
        expect(api.checkAnswer).toHaveBeenCalledWith('the memory cells', expect.anything());
    });

    it('goes to the question box when that is where it was recorded, and a long one is not sent', async () => {
        const { store, api } = await withBoard();
        store.openAsk();
        store.appendSpoken('question', 'why '.repeat(150));
        expect(store.getState().askDraft.length).toBeGreaterThan(400);
        expect(store.getState().draft).toBe('');
        await store.ask();
        expect(api.ask).not.toHaveBeenCalled();
    });
});
