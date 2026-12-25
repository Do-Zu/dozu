import { afterEach, describe, expect, it, vi } from 'vitest';
import { inQuestion, memory, question, reply, setup } from './quizSession.fakes';
import { INextQuiz } from '../quizPlay.types';

afterEach(() => void vi.unstubAllGlobals());

describe('starting a quiz', () => {
    it('shows question 1 of a Smart mix of 10', async () => {
        const { session, api } = setup();
        const listener = vi.fn();
        session.subscribe(listener);
        expect(session.getSnapshot()).toMatchObject({ phase: 'loading', type: 'smart', length: 10 });

        await session.start();

        expect(api.next).toHaveBeenCalledWith(7, 'smart', 10);
        expect(inQuestion(session)).toMatchObject({
            quizKey: 'key-1',
            position: 0,
            total: 2,
            status: 'answering',
            pieces: ['current', 'todo'],
            practice: false,
        });
        expect(listener).toHaveBeenCalled();
    });

    it('starts again at question 1 with a new key, so a shorter second quiz works', async () => {
        const { session, api } = setup([question(1), question(2), question(3)]);
        await session.start();
        session.choose(1);
        session.next();
        session.choose(1);
        session.next();
        expect(inQuestion(session).position).toBe(2);

        api.next.mockResolvedValue(reply([question(9)]));
        await session.start({ type: 'weak' });

        expect(inQuestion(session)).toMatchObject({ position: 0, total: 1, quizKey: 'key-2', type: 'weak' });
    });

    it('waits up to 2 seconds for the answers still being saved', async () => {
        const { session, api, queue } = setup();
        let idle!: (value: boolean) => void;
        queue.whenIdle.mockReturnValue(new Promise((resolve) => (idle = resolve)));

        const started = session.start();
        await Promise.resolve();
        expect(queue.whenIdle).toHaveBeenCalledWith(2000);
        expect(api.next).not.toHaveBeenCalled();

        idle(false);
        await started;
        expect(api.next).toHaveBeenCalled();
    });

    it('ignores the reply of a start that another has replaced', async () => {
        const { session, api } = setup();
        let late!: (quiz: INextQuiz) => void;
        api.next.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));

        const first = session.start({ type: 'wrong' });
        await vi.waitFor(() => expect(api.next).toHaveBeenCalledTimes(1));
        await session.start({ type: 'weak' });
        late(reply([question(99)]));
        await first;

        expect(inQuestion(session)).toMatchObject({ type: 'weak', question: { questionId: 1 } });
    });

    it('offers Retry when the quiz cannot be loaded', async () => {
        const { session, api } = setup();
        api.next.mockRejectedValueOnce(new Error('offline'));

        await session.start({ type: 'weak' });
        expect(session.getSnapshot().phase).toBe('error');

        await session.retry();
        expect(inQuestion(session).type).toBe('weak');
    });

    it('says when the lesson has no questions', async () => {
        const { session, api } = setup();
        api.next.mockResolvedValue(reply([], { hasQuestions: false }));

        await session.start({ type: 'weak' });

        expect(session.getSnapshot().phase).toBe('empty');
        expect(api.next).toHaveBeenCalledTimes(1);
    });

    it('is all caught up when a Smart mix has nothing to serve', async () => {
        const { session, api } = setup();
        api.next.mockResolvedValue(reply([], { nextReview: '2026-12-26T00:00:00.000Z' }));

        await session.start();

        expect(session.getSnapshot()).toMatchObject({ phase: 'caughtUp', nextReview: '2026-12-26T00:00:00.000Z' });
    });

    it('takes a Smart mix when another type has nothing left', async () => {
        const { session, api } = setup();
        api.next.mockResolvedValueOnce(reply([], { type: 'wrong' }));

        await session.start({ type: 'wrong' });

        expect(api.next.mock.calls.map(([, type]) => type)).toEqual(['wrong', 'smart']);
        expect(inQuestion(session).type).toBe('smart');
    });

    it.each([
        ['due', 'smart'],
        ['weak', 'weak'],
        ['smart', 'smart'],
    ] as const)('follows a %s quiz with a %s one on "Another quiz"', async (type, next) => {
        const { session, api } = setup();
        await session.start({ type });

        await session.another();

        expect(api.next).toHaveBeenLastCalledWith(7, next, 10);
    });

    it('makes a random key without crypto.randomUUID', async () => {
        vi.stubGlobal('crypto', {});
        const { session } = setup([question(1)], { randomKey: undefined });

        await session.start();
        const first = inQuestion(session).quizKey;
        await session.start();

        expect(first.length).toBeGreaterThan(8);
        expect(inQuestion(session).quizKey).not.toBe(first);
    });
});

describe('the length of a quiz', () => {
    const KEY = 'dozu.quiz.length';

    it('is remembered on the device and starts a new quiz of the same type', async () => {
        const storage = memory();
        const { session, api } = setup(undefined, { storage });
        await session.start({ type: 'weak' });

        await session.setLength('all');

        expect(api.next).toHaveBeenLastCalledWith(7, 'weak', 'all');
        expect(session.getSnapshot()).toMatchObject({ length: 'all', type: 'weak' });
        expect(setup(undefined, { storage }).session.getSnapshot()).toMatchObject({ length: 'all', type: 'smart' });
    });

    it('reads a stored number', () => {
        const storage = memory({ [KEY]: '5' });

        expect(setup(undefined, { storage }).session.getSnapshot().length).toBe(5);
    });

    it.each(['7', 'many', ''])('is 10 when the device holds %j', (stored) => {
        const storage = memory({ [KEY]: stored });

        expect(setup(undefined, { storage }).session.getSnapshot().length).toBe(10);
    });

    it('still works when the device storage does not', async () => {
        const broken = () => {
            throw new Error('denied');
        };
        const { session, api } = setup(undefined, { storage: { getItem: broken, setItem: broken } });
        expect(session.getSnapshot().length).toBe(10);

        await session.setLength(20);

        expect(api.next).toHaveBeenLastCalledWith(7, 'smart', 20);
    });
});
