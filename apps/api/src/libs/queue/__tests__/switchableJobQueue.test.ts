import { InMemoryJobQueue } from '../inMemoryJobQueue';
import { SwitchableJobQueue } from '../switchableJobQueue';

const waitFor = async (check: () => boolean | Promise<boolean>) => {
    for (let i = 0; i < 200; i++) {
        if (await check()) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error('condition not met in time');
};

describe('SwitchableJobQueue', () => {
    it('refuses to enqueue or report status until a backend is attached', async () => {
        const queue = new SwitchableJobQueue();

        await expect(queue.enqueue('k', {})).rejects.toThrow(/not ready/i);
        await expect(queue.status('x')).rejects.toThrow(/not ready/i);
    });

    it('gives a backend attached later the workers and listeners registered before it', async () => {
        const queue = new SwitchableJobQueue();
        const settled: string[] = [];
        queue.work('k', async (p: { n: number }) => p.n + 1);
        queue.onSettled('k', (id, outcome) => settled.push(`${id}:${outcome.state}`));

        await queue.attach(new InMemoryJobQueue());
        const id = await queue.enqueue('k', { n: 1 }, { id: 'job-1' });

        await waitFor(() => settled.length === 1);
        expect(settled).toEqual(['job-1:succeeded']);
        expect(await queue.status(id)).toMatchObject({ state: 'succeeded', result: 2 });
    });

    it('does not call a listener that unsubscribed before the backend was attached', async () => {
        const queue = new SwitchableJobQueue();
        const listener = jest.fn();
        queue.work('k', async () => 'ok');
        queue.onSettled('k', listener)();

        await queue.attach(new InMemoryJobQueue());
        await queue.enqueue('k', {});
        await new Promise(resolve => setTimeout(resolve, 30));

        expect(listener).not.toHaveBeenCalled();
    });

    it('replaces an earlier backend: stops it and moves the workers over', async () => {
        const queue = new SwitchableJobQueue();
        const first = new InMemoryJobQueue();
        queue.work('k', async () => 'ok');
        await queue.attach(first);

        await queue.attach(new InMemoryJobQueue());
        const id = await queue.enqueue('k', {});

        await expect(first.enqueue('k', {})).rejects.toThrow(/stopped/i);
        await waitFor(async () => (await queue.status(id))?.state === 'succeeded');
    });

    it('stops the backend it was given', async () => {
        const queue = new SwitchableJobQueue();
        const backend = new InMemoryJobQueue();
        await queue.attach(backend);

        await queue.stop();

        await expect(backend.enqueue('k', {})).rejects.toThrow(/stopped/i);
    });
});
