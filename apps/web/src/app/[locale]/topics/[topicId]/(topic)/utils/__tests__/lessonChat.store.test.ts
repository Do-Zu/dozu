import { describe, expect, it, vi } from 'vitest';
import { ILessonChatView } from '../../types/lessonChat.type';
import { createLessonChatStore, replyTo } from '../lessonChat.store';

const view = (patch: Partial<ILessonChatView> = {}): ILessonChatView => ({
    available: true,
    sourceKind: 'video',
    providerReady: true,
    messages: [],
    ...patch,
});

const packet = (body: Record<string, unknown>) => `data: ${JSON.stringify(body)}\n\n`;

/** A stream the test writes into, as the Local Service would. */
function fakeStream() {
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (stream = c) });
    const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
        init?.signal?.addEventListener('abort', () => stream.error(new Error('aborted')));
        return new Response(body, { status: 200 });
    });
    return {
        fetch: fetch as unknown as typeof globalThis.fetch,
        calls: fetch.mock.calls,
        write: (data: Record<string, unknown>) => stream.enqueue(new TextEncoder().encode(packet(data))),
        end: () => stream.close(),
    };
}

const storeWith = (fetch: typeof globalThis.fetch, getChat = async () => view()) =>
    createLessonChatStore({ getChat, clearChat: vi.fn(async () => undefined), streamUrl: '/stream', fetch });

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const contents = (store: ReturnType<typeof storeWith>) => store.getState().messages.map((m) => m.content);

describe('createLessonChatStore', () => {
    it('loads the saved conversation', async () => {
        const saved = view({ messages: [{ messageId: 1, role: 'user', content: 'hi', createdAt: '' }] });
        const store = storeWith(fakeStream().fetch, async () => saved);

        await store.load();

        expect(store.getState()).toMatchObject({ load: 'ready', available: true, providerReady: true });
        expect(contents(store)).toEqual(['hi']);
    });

    it('streams a reply into the pending question, then keeps the exchange', async () => {
        const server = fakeStream();
        const store = storeWith(server.fetch);

        const done = store.send('  What is stress? ', 221);
        await tick();
        server.write({ status: 'connected' });
        server.write({ status: 'connected', data: 'It is ' });
        await tick();

        expect(store.getState().pending).toMatchObject({
            question: 'What is stress?',
            answer: 'It is ',
            status: 'streaming',
        });
        expect(JSON.parse(server.calls[0][1]!.body as string)).toEqual({ message: 'What is stress?', position: 221 });

        server.write({ status: 'connected', data: 'a response.' });
        server.write({ status: 'completed' });
        await done;

        expect(store.getState()).toMatchObject({ pending: null, sharedPosition: 221 });
        expect(contents(store)).toEqual(['What is stress?', 'It is a response.']);
    });

    it('marks a reply cut off at the length limit, when it arrives and when it is read again', async () => {
        const server = fakeStream();
        const saved = view({
            messages: [{ messageId: 2, role: 'assistant', content: 'first, the', truncated: true, createdAt: '' }],
        });
        const store = storeWith(server.fetch, async () => saved);

        const done = store.send('What are the steps?', null);
        await tick();
        server.write({ status: 'connected', data: 'first, the' });
        server.write({ status: 'completed', truncated: true });
        await done;

        expect(store.getState().messages.map((m) => m.truncated)).toEqual([undefined, true]);

        await store.load();

        expect(store.getState().messages).toMatchObject([{ content: 'first, the', truncated: true }]);
    });

    it('keeps a failed question for Retry, and notices a missing provider', async () => {
        const server = fakeStream();
        const store = storeWith(server.fetch);
        await store.load();

        const done = store.send('Why?', null);
        await tick();
        server.write({ status: 'error', message: 'No AI provider is set up yet', code: 'no_provider' });
        await done;

        expect(store.getState().pending).toMatchObject({ status: 'failed', error: { code: 'no_provider' } });
        expect(store.getState().providerReady).toBe(false);
        expect(contents(store)).toEqual([]);
        expect(server.calls).toHaveLength(1);
    });

    it('keeps what had arrived when stopped, and takes one question at a time', async () => {
        const server = fakeStream();
        const store = storeWith(server.fetch);

        const done = store.send('Why?', null);
        await tick();
        void store.send('And how?', null);
        server.write({ status: 'connected', data: 'Because' });
        await tick();
        store.stop();
        await done;

        expect(server.calls).toHaveLength(1);
        expect(store.getState().pending).toBeNull();
        expect(contents(store)).toEqual(['Why?', 'Because']);
    });

    it('does not let a slower load drop a reply that arrived meanwhile', async () => {
        const server = fakeStream();
        let answerLoad!: (value: ILessonChatView) => void;
        const store = storeWith(server.fetch, () => new Promise<ILessonChatView>((resolve) => (answerLoad = resolve)));

        const loading = store.load();
        const done = store.send('Why?', null);
        await tick();
        server.write({ status: 'connected', data: 'Because.' });
        server.write({ status: 'completed' });
        await done;
        answerLoad(view());
        await loading;

        expect(contents(store)).toEqual(['Why?', 'Because.']);
    });

    it('says the connection was lost when the stream just ends', async () => {
        const server = fakeStream();
        const store = storeWith(server.fetch);

        const done = store.send('Why?', null);
        await tick();
        server.end();
        await done;

        expect(store.getState().pending).toMatchObject({ status: 'failed', error: { code: 'connection_lost' } });
    });

    it('clears the conversation', async () => {
        const saved = view({ messages: [{ messageId: 1, role: 'user', content: 'hi', createdAt: '' }] });
        const store = storeWith(fakeStream().fetch, async () => saved);
        await store.load();

        await store.clear();

        expect(contents(store)).toEqual([]);
    });
});

describe('what the chat holds for one question', () => {
    const saved = (messageId: number, role: 'user' | 'assistant', content: string) => ({ messageId, role, content, createdAt: '' });

    it('is nothing while another question is being answered, then its own reply, streaming and kept', async () => {
        const server = fakeStream();
        const store = storeWith(server.fetch, async () => view({ messages: [saved(1, 'user', 'old'), saved(2, 'assistant', 'old reply')] }));
        await store.load();
        const done = store.send('Chat tab question', null);
        await tick();
        server.write({ status: 'connected', data: 'Chat tab reply' });
        await tick();

        expect(replyTo(store.getState(), null)).toEqual({ answer: '', pending: null });
        expect(replyTo(store.getState(), 'Stuck question')).toEqual({ answer: '', pending: null });
        expect(replyTo(store.getState(), 'Chat tab question')).toMatchObject({ answer: 'Chat tab reply', pending: { status: 'streaming' } });

        server.write({ status: 'completed' });
        await done;
        expect(replyTo(store.getState(), 'Stuck question')).toEqual({ answer: '', pending: null });
        expect(replyTo(store.getState(), ' Chat tab question ')).toEqual({ answer: 'Chat tab reply', pending: null });
    });
});
