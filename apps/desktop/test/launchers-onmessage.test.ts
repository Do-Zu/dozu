import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { ChildMessageHandler, SHUTDOWN_SUPPORTED_MESSAGE, utilityProcessLauncher, UtilityProcessApi } from '../src/supervisor/launchers';

// The Local Service is relaunched after a crash: each child needs its own handler bound to its own postMessage,
// or an answer for the new child would go to the dead one.
const fakeChild = () =>
    Object.assign(new EventEmitter(), {
        posted: [] as unknown[],
        pid: 1,
        stdout: null,
        stderr: null,
        kill: () => true,
        postMessage(m: unknown) {
            this.posted.push(m);
        },
    });

const setup = (onMessage?: ChildMessageHandler, log: (l: string) => void = () => {}, breakPost = false) => {
    const children: ReturnType<typeof fakeChild>[] = [];
    const api = {
        fork: () => {
            const c = fakeChild();
            if (breakPost) c.postMessage = () => { throw new Error('gone'); };
            children.push(c);
            return c;
        },
    } as unknown as UtilityProcessApi;
    const launch = utilityProcessLauncher(api, 'entry.js', () => ({ env: {} }), log, 'local-service', onMessage);
    return { children, launch, ctx: (attempt: number) => ({ port: 1, token: 't', attempt }) };
};

describe('utilityProcessLauncher onMessage', () => {
    it('hands each message to the handler with a reply bound to that child', () => {
        const seen: unknown[] = [];
        const { children, launch, ctx } = setup((m, reply) => {
            seen.push(m);
            reply({ echo: m });
        });
        launch(ctx(1));
        children[0].emit('message', { type: 'x', n: 1 });
        expect(seen).toEqual([{ type: 'x', n: 1 }]);
        expect(children[0].posted).toEqual([{ echo: { type: 'x', n: 1 } }]);
    });

    it('binds a fresh handler to every relaunched child and answers the right one', () => {
        const { children, launch, ctx } = setup((m, reply) => reply({ for: (m as { who: string }).who }));
        launch(ctx(1));
        launch(ctx(2));
        children[0].emit('message', { who: 'first' });
        children[1].emit('message', { who: 'second' });
        expect(children[0].posted).toEqual([{ for: 'first' }]);
        expect(children[1].posted).toEqual([{ for: 'second' }]);
    });

    it('answers asynchronously to the same child', async () => {
        const { children, launch, ctx } = setup(async (_m, reply) => {
            await Promise.resolve();
            reply('late');
        });
        launch(ctx(1));
        launch(ctx(2));
        children[1].emit('message', {});
        await new Promise((r) => setTimeout(r, 0));
        expect(children[0].posted).toEqual([]);
        expect(children[1].posted).toEqual(['late']);
    });

    it('keeps the shutdown announcement to itself', () => {
        const seen: unknown[] = [];
        const { children, launch, ctx } = setup((m) => {
            seen.push(m);
        });
        const proc = launch(ctx(1));
        children[0].emit('message', { type: SHUTDOWN_SUPPORTED_MESSAGE });
        expect(proc.requestStop).toBeTypeOf('function');
        expect(seen).toEqual([]);
    });

    it('survives a handler that throws or rejects, without logging the message', async () => {
        const logs: string[] = [];
        let mode = 0;
        const { children, launch, ctx } = setup(() => {
            if (mode === 0) throw new Error('boom sk-secret');
            return Promise.reject(new Error('boom sk-secret'));
        }, (l) => logs.push(l));
        launch(ctx(1));
        expect(() => children[0].emit('message', { value: 'sk-secret' })).not.toThrow();
        mode = 1;
        expect(() => children[0].emit('message', { value: 'sk-secret' })).not.toThrow();
        await new Promise((r) => setTimeout(r, 0));
        expect(logs.length).toBe(2);
        expect(logs.join('\n')).not.toContain('sk-secret');
    });

    it('survives a reply to a child that is already gone', () => {
        const { children, launch, ctx } = setup((_m, reply) => reply('x'), () => {}, true);
        launch(ctx(1));
        expect(() => children[0].emit('message', {})).not.toThrow();
    });

    it('works with no handler', () => {
        const { children, launch, ctx } = setup();
        launch(ctx(1));
        expect(() => children[0].emit('message', { type: 'dozu:secret-request' })).not.toThrow();
        expect(children[0].posted).toEqual([]);
    });
});
