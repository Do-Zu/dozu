import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    LessonBoardRequestError,
    type AskBody,
    type AskEvent,
    type BoardSnapshot,
    type ObjectionResult,
} from '../../types/lessonBoard.type';
import { latestLit } from '../boardReply.utils';
import { createLessonBoardStore, type LessonBoardApi } from '../lessonBoard.store';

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

/** An answer that arrives when the test says so, and ends when the request is closed. */
function channel() {
    const queue: Array<AskEvent | Error> = [];
    let wake: (() => void) | null = null;
    let signal!: AbortSignal;
    let body!: AskBody;
    const push = (...items: Array<AskEvent | Error>) => {
        queue.push(...items);
        wake?.();
    };
    async function* run(b: AskBody, s: AbortSignal): AsyncGenerator<AskEvent> {
        body = b;
        signal = s;
        for (;;) {
            while (queue.length === 0) await new Promise<void>((resolve) => (wake = resolve));
            const next = queue.shift()!;
            if (next instanceof Error) throw next;
            yield next;
            if (next.type === 'done') return;
        }
    }
    return { run, push, signals: () => signal, body: () => body };
}

const objection = (over: Partial<ObjectionResult> = {}): ObjectionResult => ({
    verdict: 'supported',
    reply: 'The lesson says so.',
    quote: 'the cluster manager launches executors',
    at: '12:38',
    correction: '',
    ...over,
});

async function boardWith(over: Partial<BoardSnapshot> = {}) {
    const channels: ReturnType<typeof channel>[] = [];
    const api = {
        overview: vi.fn<LessonBoardApi['overview']>(async () => ({ available: true, sourceKind: 'video', providerReady: true, board: snapshot(over) })),
        make: vi.fn<LessonBoardApi['make']>(),
        save: vi.fn<LessonBoardApi['save']>(async () => ({ updatedAt: 'x' })),
        checkAnswer: vi.fn<LessonBoardApi['checkAnswer']>(),
        reveal: vi.fn<LessonBoardApi['reveal']>(async () => ({ answer: { title: 'Launches', idea: ['It launches executors.'], at: '12:38', quote: 'q' } })),
        explain: vi.fn<LessonBoardApi['explain']>(),
        ask: vi.fn<LessonBoardApi['ask']>((body, signal) => {
            const c = channel();
            channels.push(c);
            return c.run(body, signal);
        }),
        object: vi.fn<LessonBoardApi['object']>(async () => objection()),
        remove: vi.fn<LessonBoardApi['remove']>(),
    };
    let n = 0;
    const store = createLessonBoardStore({ api, language: () => 'en', saveDelayMs: 1000, newId: () => `q${++n}`, now: () => 1000 + n });
    await store.load();
    store.open(
        { passage: { kind: 'video', start: 730, end: 795 }, label: 'x', words: 5, kind: 'auto', confusion: '', screenNote: '' },
        795,
    );
    store.openExisting();
    return { api, store, channels };
}

const flush = () => vi.advanceTimersByTimeAsync(0);
const type = (store: Awaited<ReturnType<typeof boardWith>>['store'], text: string) => {
    store.openAsk();
    store.setAskDraft(text);
};

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => vi.useRealTimers());

describe('asking about the board', () => {
    it('streams the text, lights parts, keeps the offer, and keeps the exchange when it is done', async () => {
        const { store, channels } = await boardWith();
        type(store, 'why the driver?');
        const done = store.ask();
        expect(store.getState().askDraft).toBe('');
        expect(store.getState().asking).toMatchObject({ question: 'why the driver?', text: '' });
        channels[0].push({ type: 'text', text: 'The Driver ' }, { type: 'light', partId: 'a' }, { type: 'text', text: 'asks [12:24].' }, { type: 'offer' });
        await flush();
        expect(store.getState().asking).toMatchObject({ text: 'The Driver asks [12:24].', lit: ['a'], offersAnswer: true });
        channels[0].push({ type: 'done' });
        await done;
        const { messages } = store.getState().board!;
        expect(store.getState().asking).toBeNull();
        expect(messages.map((m) => [m.role, m.text])).toEqual([
            ['user', 'why the driver?'],
            ['tutor', 'The Driver asks [12:24].'],
        ]);
        expect(messages[1]).toMatchObject({ lit: ['a'], offersAnswer: true });
        expect(messages[1].stopped).toBeUndefined();
    });

    it('sends the id, the part asked about and the facts, and never anything from the drawing', async () => {
        const { store, channels } = await boardWith();
        store.getBoardStore()!.getState().select('a');
        type(store, 'what is this?');
        store.openAsk('a');
        void store.ask();
        await flush();
        const body = channels[0].body();
        expect(body).toMatchObject({ id: 'q1', question: 'what is this?', partId: 'a', facts: { selectedPartId: 'a', circled: [], linked: [], notes: [] } });
    });

    it('Stop ends it at once: the request is closed and the text that arrived stays, marked stopped', async () => {
        const { store, channels } = await boardWith();
        type(store, 'q');
        void store.ask();
        channels[0].push({ type: 'text', text: 'Half an answ' });
        await flush();
        store.stopAnswer();
        expect(channels[0].signals().aborted).toBe(true);
        expect(store.getState().asking).toBeNull();
        expect(store.getState().board!.messages.at(-1)).toMatchObject({ role: 'tutor', text: 'Half an answ', stopped: true });
    });

    it('an answer that finishes after it was stopped changes nothing', async () => {
        const { store, channels } = await boardWith();
        type(store, 'q');
        const run = store.ask();
        channels[0].push({ type: 'text', text: 'Half' });
        await flush();
        store.stopAnswer();
        channels[0].push({ type: 'text', text: ' and the rest' }, { type: 'done', message: { id: 'q1:answer', role: 'tutor', text: 'Half and the rest', sentAt: 1 } });
        await run;
        const messages = store.getState().board!.messages;
        expect(messages).toHaveLength(2);
        expect(messages[1]).toMatchObject({ text: 'Half', stopped: true });
    });

    it('Stop before any text arrived keeps nothing and puts the question back in the box', async () => {
        const { store } = await boardWith();
        type(store, 'my question');
        void store.ask();
        store.stopAnswer();
        expect(store.getState().board!.messages).toEqual([]);
        expect(store.getState().askDraft).toBe('my question');
        expect(store.getState().mode).toBe('question');
    });

    it('sending another question stops the first at once and keeps what it had', async () => {
        const { store, channels } = await boardWith();
        type(store, 'first');
        void store.ask();
        channels[0].push({ type: 'text', text: 'One two' });
        await flush();
        store.setAskDraft('second');
        void store.ask();
        expect(channels[0].signals().aborted).toBe(true);
        expect(store.getState().asking).toMatchObject({ question: 'second' });
        expect(store.getState().board!.messages).toMatchObject([{ text: 'first' }, { text: 'One two', stopped: true }]);
        channels[1].push({ type: 'text', text: 'Two' }, { type: 'done' });
        await flush();
        expect(store.getState().board!.messages.map((m) => m.text)).toEqual(['first', 'One two', 'second', 'Two']);
    });

    it('a failed answer is not kept: the question is back in the box with the reason', async () => {
        const { store, channels } = await boardWith();
        type(store, 'will fail');
        const run = store.ask();
        channels[0].push({ type: 'text', text: 'Partial' }, new LessonBoardRequestError('Provider down', undefined, 'provider_error'));
        await run;
        expect(store.getState().board!.messages).toEqual([]);
        expect(store.getState().asking).toBeNull();
        expect(store.getState().askDraft).toBe('will fail');
        expect(store.getState().askError).toMatchObject({ code: 'provider_error', question: 'will fail' });
    });

    it('drops the failure notice when the learner leaves the question box, and the question stays in its box', async () => {
        const { store, channels } = await boardWith();
        type(store, 'will fail');
        const run = store.ask();
        channels[0].push(new LessonBoardRequestError('x'));
        await run;
        expect(store.getState().askError).not.toBeNull();

        store.backToAnswer();
        expect(store.getState()).toMatchObject({ mode: 'answer', askError: null, askDraft: 'will fail' });
    });

    it('asks the answer box to take the focus when the learner comes back to it, once', async () => {
        const { store } = await boardWith();
        expect(store.getState().focusAnswer).toBe(false);
        store.openAsk();
        expect(store.getState().focusAnswer).toBe(false);

        store.backToAnswer();
        expect(store.getState().focusAnswer).toBe(true);
        store.answerFocused();
        expect(store.getState().focusAnswer).toBe(false);
    });

    it('a failed answer does not overwrite a new question the learner has typed meanwhile', async () => {
        const { store, channels } = await boardWith();
        type(store, 'old');
        const run = store.ask();
        store.setAskDraft('new thought');
        channels[0].push(new LessonBoardRequestError('x'));
        await run;
        expect(store.getState().askDraft).toBe('new thought');
    });

    it('a reopened board lights the parts of its latest saved answer again', async () => {
        const { store } = await boardWith({
            messages: [
                { id: 'q1', role: 'user', text: 'one', sentAt: 1 },
                { id: 'q1:a', role: 'tutor', text: 'The Driver.', lit: ['a'], sentAt: 2 },
                { id: 'q2', role: 'user', text: 'two', sentAt: 3 },
                { id: 'q2:a', role: 'tutor', text: 'The slot.', lit: ['a', 'b'], sentAt: 4 },
            ],
        });
        const { board, asking } = store.getState();

        expect(latestLit(board!.messages, asking)).toEqual(['a', 'b']);
    });

    it('keeps the answer box and the question box apart, and the typing in both', async () => {
        const { store } = await boardWith();
        store.setDraft('my answer');
        store.openAsk();
        store.setAskDraft('my question');
        store.backToAnswer();
        expect(store.getState()).toMatchObject({ mode: 'answer', draft: 'my answer', askDraft: 'my question' });
        store.openAsk();
        expect(store.getState()).toMatchObject({ mode: 'question', draft: 'my answer', askDraft: 'my question' });
    });

    it('saves the question draft, and a reopened board comes back in the question box', async () => {
        const { api, store } = await boardWith();
        store.openAsk();
        store.setAskDraft('half typed');
        await vi.advanceTimersByTimeAsync(1100);
        expect(api.save).toHaveBeenCalledWith({ askDraft: 'half typed' });
        await store.close();
        store.openExisting();
        expect(store.getState()).toMatchObject({ mode: 'question', askDraft: 'half typed' });
    });

    it('a question about a part is kept apart until it is sent', async () => {
        const { store } = await boardWith();
        store.openAsk('a');
        expect(store.getState().askScope).toBe('a');
        store.clearAskScope();
        expect(store.getState().askScope).toBeNull();
    });

    it('closing the board while an answer streams stops it and keeps what arrived', async () => {
        const { store, channels } = await boardWith();
        type(store, 'q');
        void store.ask();
        channels[0].push({ type: 'text', text: 'Some words' });
        await flush();
        await store.close();
        expect(channels[0].signals().aborted).toBe(true);
        expect(store.getState().existing!.messages.at(-1)).toMatchObject({ text: 'Some words', stopped: true });
    });

    it('leaving the page does the same', async () => {
        const { store, channels } = await boardWith();
        type(store, 'q');
        void store.ask();
        channels[0].push({ type: 'text', text: 'Some words' });
        await flush();
        store.stop();
        expect(channels[0].signals().aborted).toBe(true);
        expect(store.getState().board!.messages.at(-1)).toMatchObject({ stopped: true });
    });

    it('Show the answer while an answer streams does not stop it', async () => {
        const { store, channels } = await boardWith();
        type(store, 'q');
        void store.ask();
        channels[0].push({ type: 'text', text: 'Words' });
        await flush();
        await store.reveal();
        expect(channels[0].signals().aborted).toBe(false);
        expect(store.getState().board!.answer).not.toBeNull();
        channels[0].push({ type: 'done' });
        await flush();
        expect(store.getState().board!.answer).not.toBeNull();
        expect(store.getState().board!.messages).toHaveLength(2);
    });

    it('asking does not need the box to be empty or full: it works after the answer is shown', async () => {
        const { store, channels } = await boardWith({ shown: true, answer: { title: 't', idea: [], at: '12:38', quote: '' } });
        type(store, 'q');
        void store.ask();
        channels[0].push({ type: 'done' });
        await flush();
        expect(store.getState().board!.messages).toHaveLength(2);
    });
});

describe('"I disagree"', () => {
    it('is open before the box is filled, and keeps what the tutor said with the board', async () => {
        const { api, store } = await boardWith();
        store.openObjection();
        store.setObjectionDraft('I think the driver launches them');
        await store.submitObjection();
        expect(api.object).toHaveBeenCalledWith({ id: 'q1', objection: 'I think the driver launches them' }, expect.any(AbortSignal));
        expect(store.getState().objectionResult).toMatchObject({ verdict: 'supported' });
        expect(store.getState().board!.objections).toHaveLength(1);
        expect(store.getState().board!.doubted).toBe(false);
    });

    it('marks the board doubted when it is too simple or wrong, and keeps the correction', async () => {
        const { api, store } = await boardWith({ answer: { title: 't', idea: [], at: '12:38', quote: '' }, shown: true });
        api.object.mockResolvedValueOnce(objection({ verdict: 'too_simple', correction: 'In standalone mode a Worker starts it.', quote: '', at: '' }));
        store.openObjection();
        store.setObjectionDraft('workers start executors');
        await store.submitObjection();
        expect(store.getState().board!.doubted).toBe(true);
        expect(store.getState().board!.objections[0]).toMatchObject({ afterAnswer: true, correction: 'In standalone mode a Worker starts it.' });
    });

    it('a failed objection keeps what was typed and counts nothing', async () => {
        const { api, store } = await boardWith();
        api.object.mockRejectedValueOnce(new LessonBoardRequestError('down', undefined, 'provider_error'));
        store.openObjection();
        store.setObjectionDraft('I disagree');
        await store.submitObjection();
        expect(store.getState()).toMatchObject({ objectionDraft: 'I disagree', objectionBusy: false, objectionError: { code: 'provider_error' } });
        expect(store.getState().board!.objections).toEqual([]);
    });

    it('going back ends a check that is running', async () => {
        const { api, store } = await boardWith();
        let signal!: AbortSignal;
        api.object.mockImplementationOnce((_, s) => {
            signal = s;
            return new Promise(() => undefined);
        });
        store.openObjection();
        store.setObjectionDraft('x');
        void store.submitObjection();
        store.closeObjection();
        expect(signal.aborted).toBe(true);
        expect(store.getState().objecting).toBe(false);
    });

    it('"I still disagree" is saved with the board and closes it', async () => {
        const { api, store } = await boardWith();
        store.openObjection();
        await store.stillDisagree();
        expect(api.save).toHaveBeenCalledWith({ stillDisagrees: true });
        expect(store.getState().phase).toBe('closed');
        expect(store.getState().existing!.stillDisagrees).toBe(true);
    });

    it('a correction withheld while the box was empty is read again once the answer is shown', async () => {
        const { api, store } = await boardWith();
        api.object.mockResolvedValueOnce(objection({ verdict: 'wrong', correction: '', quote: '', at: '' }));
        store.openObjection();
        store.setObjectionDraft('wrong');
        await store.submitObjection();
        api.overview.mockResolvedValueOnce({
            available: true,
            sourceKind: 'video',
            providerReady: true,
            board: snapshot({ objections: [{ id: 'q1', text: 'wrong', verdict: 'wrong', reply: 'r', quote: '', at: '', correction: 'The real one.', afterAnswer: false, sentAt: 1 }] }),
        });
        await store.reveal();
        await flush();
        expect(store.getState().board!.objections[0].correction).toBe('The real one.');
    });
});
