import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSaveQueue } from '../saveQueue.store';
import { ISaveAnswerBody, ISavedAnswer } from '../quizPlay.types';

const body = (questionId: number, quizKey = 'a'): ISaveAnswerBody => ({
    quizKey,
    topicId: 1,
    type: 'smart',
    questionsCount: 3,
    answer: { questionId, correct: false, userAnswerIndex: 0 },
});

const saved = (finished = false): ISavedAnswer => ({ quizId: 1, quizResultId: 1, finished });
const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { response: { status } });
const offline = () => new Error('Network Error');

const flush = () => vi.advanceTimersByTimeAsync(0);
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** A Local Service whose replies the test hands out one by one. */
function fakeService() {
    const calls: number[] = [];
    let settle: { resolve: (reply: ISavedAnswer) => void; reject: (error: unknown) => void };
    const save = vi.fn((sent: ISaveAnswerBody) => {
        calls.push(sent.answer.questionId);
        return new Promise<ISavedAnswer>((resolve, reject) => (settle = { resolve, reject }));
    });
    return {
        save,
        calls,
        reply: async (finished = false) => {
            settle.resolve(saved(finished));
            await flush();
        },
        fail: async (error: unknown) => {
            settle.reject(error);
            await flush();
        },
    };
}

const queueWith = (service = fakeService(), onQuizFinished = vi.fn()) => ({
    service,
    onQuizFinished,
    queue: createSaveQueue({ save: service.save, onQuizFinished }),
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('the queue of unsaved answers', () => {
    it('sends answers one at a time, in order', async () => {
        const { queue, service } = queueWith();

        queue.push(body(1));
        queue.push(body(2));
        expect(service.calls).toEqual([1]);

        await service.reply();
        expect(service.calls).toEqual([1, 2]);
    });

    it('counts the unsaved answers of each quiz', async () => {
        const { queue, service } = queueWith();
        const listener = vi.fn();
        queue.subscribe(listener);

        queue.push(body(1, 'a'));
        queue.push(body(2, 'a'));
        queue.push(body(3, 'b'));
        const before = queue.getSnapshot();
        expect(before.a).toEqual({ unsaved: 2, failed: 0, retrying: false });
        expect(before.b).toEqual({ unsaved: 1, failed: 0, retrying: false });
        expect(queue.getSnapshot()).toBe(before);

        await service.reply();
        expect(queue.getSnapshot().a.unsaved).toBe(1);
        expect(queue.getSnapshot()).not.toBe(before);
        expect(listener).toHaveBeenCalled();
    });

    it.each([offline(), httpError(500), httpError(503), httpError(429), httpError(408)])(
        'retries %s with growing waits',
        async (error) => {
            const { queue, service } = queueWith();
            queue.push(body(1));
            queue.push(body(2));

            await service.fail(error);
            expect(queue.getSnapshot().a).toEqual({ unsaved: 2, failed: 0, retrying: true });
            await wait(999);
            expect(service.calls).toEqual([1]);
            await wait(1);
            expect(service.calls).toEqual([1, 1]);

            await service.fail(error);
            await wait(1999);
            expect(service.calls).toEqual([1, 1]);
            await wait(1);
            expect(service.calls).toEqual([1, 1, 1]);

            await service.reply();
            expect(service.calls).toEqual([1, 1, 1, 2]);
            expect(queue.getSnapshot().a).toEqual({ unsaved: 1, failed: 0, retrying: false });
        },
    );

    it('never waits longer than 30 seconds, and never gives up', async () => {
        const { queue, service } = queueWith();
        queue.push(body(1));

        for (let i = 0; i < 20; i++) {
            await service.fail(offline());
            await wait(30_000);
        }

        expect(service.calls).toHaveLength(21);
    });

    it('drops an answer the service refuses, counts it, and sends the ones behind it', async () => {
        const { queue, service } = queueWith();
        queue.push(body(1));
        queue.push(body(2));

        await service.fail(httpError(400));

        expect(service.calls).toEqual([1, 2]);
        expect(queue.getSnapshot().a).toEqual({ unsaved: 1, failed: 1, retrying: false });
    });

    it('sends again at once when asked to', async () => {
        const { queue, service } = queueWith();
        queue.push(body(1));
        await service.fail(offline());

        queue.retryNow();
        expect(service.calls).toEqual([1, 1]);
        queue.retryNow(); // already on its way
        await wait(60_000);
        expect(service.calls).toEqual([1, 1]);
    });

    it('says when it is idle, waiting no longer than allowed', async () => {
        const { queue, service } = queueWith();
        await expect(queue.whenIdle(2000)).resolves.toBe(true);

        queue.push(body(1));
        const first = vi.fn();
        void queue.whenIdle(2000).then(first);
        await service.reply();
        expect(first).toHaveBeenCalledWith(true);

        queue.push(body(2));
        const second = vi.fn();
        void queue.whenIdle(2000).then(second);
        await wait(1999);
        expect(second).not.toHaveBeenCalled();
        await wait(1);
        expect(second).toHaveBeenCalledWith(false);
    });

    it('tells once when the service first says a quiz is finished', async () => {
        const { queue, service, onQuizFinished } = queueWith();
        queue.push(body(1));
        await service.reply(false);
        expect(onQuizFinished).not.toHaveBeenCalled();

        queue.push(body(2));
        await service.reply(true);
        queue.push(body(2));
        await service.reply(true);

        expect(onQuizFinished).toHaveBeenCalledTimes(1);
    });

    it.each([
        () => {
            throw new Error('no streak');
        },
        () => Promise.reject(new Error('no streak')),
    ])('is not disturbed when that telling fails', async (failing) => {
        const onQuizFinished = vi.fn(failing);
        const { queue, service } = queueWith(fakeService(), onQuizFinished);
        queue.push(body(1));
        queue.push(body(2));

        await service.reply(true);
        await service.reply();

        expect(onQuizFinished).toHaveBeenCalledTimes(1);
        expect(queue.getSnapshot().a).toEqual({ unsaved: 0, failed: 0, retrying: false });
    });
});
