/* eslint-disable no-undef */
import { InMemoryJobQueue } from '../inMemoryJobQueue';
import type { Settled } from '../jobQueue';

const tick = () => new Promise(resolve => setImmediate(resolve));

// Wall-clock deadline, not an attempt count: under full-suite load a 5 ms sleep can take far longer,
// so counting attempts turned a slow machine into a failed test.
async function waitFor(check: () => boolean | Promise<boolean>, timeoutMs = 15_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (await check()) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error('condition not met in time');
}

// The default 5 s per-test limit is what failed under full-suite load (the worker stalled, backoff is only 1-2 ms).
jest.setTimeout(30_000);

describe('InMemoryJobQueue', () => {
    let queue: InMemoryJobQueue;

    beforeEach(() => {
        queue = new InMemoryJobQueue();
    });

    afterEach(async () => {
        await queue.stop();
    });

    it('runs an enqueued job through its handler and keeps the result', async () => {
        queue.work('generate', async (payload: { n: number }) => payload.n * 2);

        const id = await queue.enqueue('generate', { n: 21 });
        await waitFor(async () => (await queue.status(id))?.state === 'succeeded');

        expect(await queue.status(id)).toMatchObject({ state: 'succeeded', result: 42, attempts: 1 });
    });

    it('uses the id the caller supplies', async () => {
        queue.work('generate', async () => 'ok');
        const id = await queue.enqueue('generate', {}, { id: 'job-123' });
        expect(id).toBe('job-123');
    });

    it('reports queued while no handler has picked the job up', async () => {
        const id = await queue.enqueue('generate', {});
        expect(await queue.status(id)).toMatchObject({ state: 'queued', attempts: 0 });
    });

    it('returns undefined status for an unknown job', async () => {
        expect(await queue.status('nope')).toBeUndefined();
    });

    it('retries a failing handler up to the configured attempts, then fails with the error', async () => {
        const handler = jest.fn().mockRejectedValue(new Error('boom'));
        queue.work('generate', handler);

        const id = await queue.enqueue('generate', {}, { retries: 3, backoffMs: 1 });
        await waitFor(async () => (await queue.status(id))?.state === 'failed');

        expect(handler).toHaveBeenCalledTimes(3);
        expect(await queue.status(id)).toMatchObject({ state: 'failed', error: 'boom', attempts: 3 });
    });

    it('succeeds when a later attempt works', async () => {
        const handler = jest.fn().mockRejectedValueOnce(new Error('flaky')).mockResolvedValueOnce('fine');
        queue.work('generate', handler);

        const id = await queue.enqueue('generate', {}, { retries: 2, backoffMs: 1 });
        await waitFor(async () => (await queue.status(id))?.state === 'succeeded');

        expect(await queue.status(id)).toMatchObject({ result: 'fine', attempts: 2 });
    });

    it('still runs the retry when its timer fires before the clock reaches the backoff deadline', async () => {
        // Timers may fire a little early relative to Date.now(); simulate it by stepping the clock back
        // right after the first failure has been scheduled.
        const realNow = Date.now.bind(Date);
        let offset = 0;
        const clock = jest.spyOn(Date, 'now').mockImplementation(() => realNow() + offset);
        try {
            const handler = jest
                .fn()
                .mockImplementationOnce(async () => {
                    setImmediate(() => (offset = -50));
                    throw new Error('flaky');
                })
                .mockResolvedValueOnce('fine');
            queue.work('generate', handler);

            const id = await queue.enqueue('generate', {}, { retries: 2, backoffMs: 5 });
            await waitFor(async () => (await queue.status(id))?.state === 'succeeded');

            expect(await queue.status(id)).toMatchObject({ result: 'fine', attempts: 2 });
        } finally {
            clock.mockRestore();
        }
    });

    it('never runs more jobs at once than the handler concurrency', async () => {
        let running = 0;
        let peak = 0;
        queue.work(
            'generate',
            async () => {
                running++;
                peak = Math.max(peak, running);
                await new Promise(resolve => setTimeout(resolve, 10));
                running--;
            },
            { concurrency: 2 }
        );

        const ids = await Promise.all([1, 2, 3, 4, 5].map(() => queue.enqueue('generate', {})));
        await waitFor(async () =>
            (await Promise.all(ids.map(id => queue.status(id)))).every(s => s?.state === 'succeeded')
        );

        expect(peak).toBe(2);
    });

    it('does not run a job for a different kind', async () => {
        const handler = jest.fn();
        queue.work('other', handler);
        const id = await queue.enqueue('generate', {});
        await tick();
        expect(handler).not.toHaveBeenCalled();
        expect((await queue.status(id))?.state).toBe('queued');
    });

    it('picks up jobs that were enqueued before a handler was registered', async () => {
        const id = await queue.enqueue('generate', { n: 1 });
        queue.work('generate', async (p: { n: number }) => p.n + 1);
        await waitFor(async () => (await queue.status(id))?.state === 'succeeded');
        expect((await queue.status(id))?.result).toBe(2);
    });

    it('tells listeners when a job settles, and stops after unsubscribe', async () => {
        queue.work('generate', async (p: { fail?: boolean }) => {
            if (p.fail) throw new Error('nope');
            return 'done';
        });
        const seen: Array<[string, Settled]> = [];
        const unsubscribe = queue.onSettled('generate', (id, outcome) => seen.push([id, outcome]));

        const ok = await queue.enqueue('generate', {});
        const bad = await queue.enqueue('generate', { fail: true });
        await waitFor(() => seen.length === 2);

        expect(seen).toEqual(
            expect.arrayContaining([
                [ok, { state: 'succeeded', result: 'done' }],
                [bad, { state: 'failed', error: 'nope' }],
            ])
        );

        unsubscribe();
        const later = await queue.enqueue('generate', {});
        await waitFor(async () => (await queue.status(later))?.state === 'succeeded');
        expect(seen).toHaveLength(2);
    });

    it('stop() waits for running jobs and then refuses new work', async () => {
        let finished = false;
        queue.work('generate', async () => {
            await new Promise(resolve => setTimeout(resolve, 20));
            finished = true;
        });
        await queue.enqueue('generate', {});
        await tick();

        await queue.stop();

        expect(finished).toBe(true);
        await expect(queue.enqueue('generate', {})).rejects.toThrow(/stopped/i);
    });

    it('keeps only a bounded number of finished jobs', async () => {
        const small = new InMemoryJobQueue({ keepFinished: 2 });
        small.work('generate', async () => 'x');
        const ids: string[] = [];
        for (let i = 0; i < 4; i++) {
            ids.push(await small.enqueue('generate', {}));
            await waitFor(async () => (await small.status(ids[i]))?.state === 'succeeded');
        }
        expect(await small.status(ids[0])).toBeUndefined();
        expect(await small.status(ids[3])).toBeDefined();
        await small.stop();
    });
});
