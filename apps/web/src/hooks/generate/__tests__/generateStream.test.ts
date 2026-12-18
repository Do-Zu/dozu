/* eslint-disable @typescript-eslint/naming-convention */
import { describe, expect, it, vi } from 'vitest';
import { buildStreamBody, createGenerateStream, createSseParser, GenerateStreamCallbacks } from '../generateStream';
import { extractCompleteItems, stripCodeFences } from '../normalizeStreamByStructure';

const URL = 'http://local/api/generate/v4/stream';

const packet = (p: object) => `data: ${JSON.stringify(p)}\n\n`;
const connected = packet({ status: 'connected' });
const delta = (data: string) => packet({ status: 'connected', data });
const completed = packet({ status: 'completed' });
const failed = (message: string, code: string) => packet({ status: 'error', message, code });

const CARD_1 = { q: 'What is photosynthesis?', a: 'Light into sugar' };
const CARD_2 = { q: 'Where does it happen?', a: 'Chloroplasts' };

/** A response whose body delivers the given chunks one by one. `end` false leaves the stream open until aborted. */
function sseResponse(chunks: string[], { end = true, signal }: { end?: boolean; signal?: AbortSignal } = {}) {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
        start(controller) {
            chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
            if (end) controller.close();
            signal?.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')));
        },
    });
    return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

/** A fetch that answers every call with the next of `answers`; the last answer is repeated. */
function fakeFetch(...answers: ((signal?: AbortSignal) => Response)[]) {
    let call = 0;
    return vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        const answer = answers[Math.min(call++, answers.length - 1)];
        return answer(init?.signal ?? undefined);
    });
}

function streamWith(fetchFn: ReturnType<typeof fakeFetch>, callbacks: GenerateStreamCallbacks<unknown> = {}) {
    return createGenerateStream<unknown, unknown>({
        url: URL,
        fetch: fetchFn as unknown as typeof fetch,
        headers: () => ({ 'x-dozu-launch-token': 'token-1' }),
        callbacks: () => callbacks,
    });
}

const bodyOf = (fetchFn: ReturnType<typeof fakeFetch>, call = 0) => JSON.parse(String(fetchFn.mock.calls[call][1]?.body));
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('request', () => {
    it('sends one POST per execute, to the v4 stream, with the launch token', async () => {
        const fetchFn = fakeFetch(() => sseResponse([connected, delta('[]'), completed]));
        const stream = streamWith(fetchFn);

        await stream.execute({ content: 'text', type: 'flashcard' });

        expect(fetchFn).toHaveBeenCalledTimes(1);
        const [url, init] = fetchFn.mock.calls[0];
        expect(url).toBe(URL);
        expect(init?.method).toBe('POST');
        expect((init?.headers as Record<string, string>)['x-dozu-launch-token']).toBe('token-1');
    });

    it('carries content, type and every option intact', () => {
        const options = {
            model: { connectionId: 'c1', modelId: 'm1' },
            commonGenerateOptions: { numberOfItem: 7, difficulty: 'Hard', focus: 'dates', listType: ['True or False'] },
            nodesData: [{ nodeId: 'n1', label: 'Node', startSection: 'a', endSection: 'b' }],
            mindmapGenerateOptions: { type: 'tree', instruction: 'short labels' },
        };

        const body = buildStreamBody({ content: 'text', type: 'multi_node_flashcard', options } as never);

        expect(body).toEqual({ content: 'text', type: 'multi_node_flashcard', options });
    });

    it('does not send the web-only `method` field', async () => {
        const fetchFn = fakeFetch(() => sseResponse([connected, completed]));
        await streamWith(fetchFn).execute({ content: 'x', type: 'flashcard', method: 'text' } as never);

        expect(bodyOf(fetchFn)).toEqual({ content: 'x', type: 'flashcard' });
    });
});

describe('a successful stream', () => {
    it('accumulates the text, keeps items as they complete and parses the final reply', async () => {
        const reply = JSON.stringify([CARD_1, CARD_2]);
        const onChunk = vi.fn();
        const onSuccess = vi.fn();
        const fetchFn = fakeFetch(() =>
            sseResponse([connected, delta(reply.slice(0, 40)), delta(reply.slice(40)), completed]),
        );
        const stream = streamWith(fetchFn, { onChunk, onSuccess });

        await stream.execute({ content: 'text', type: 'flashcard' });

        const state = stream.getState();
        expect(state.status).toBe('completed');
        expect(state.text).toBe(reply);
        expect(state.data).toEqual([CARD_1, CARD_2]);
        expect(state.items).toEqual([CARD_1, CARD_2]);
        expect(onSuccess).toHaveBeenCalledWith([CARD_1, CARD_2]);
        expect(onChunk).toHaveBeenCalledTimes(2);
        expect(onChunk).toHaveBeenLastCalledWith(reply.slice(40), reply);
    });

    it('reads packets split across network chunks', async () => {
        const reply = JSON.stringify([CARD_1]);
        const wire = connected + delta(reply) + completed;
        const fetchFn = fakeFetch(() => sseResponse([wire.slice(0, 17), wire.slice(17, 60), wire.slice(60)]));
        const stream = streamWith(fetchFn);

        await stream.execute({ content: 'text', type: 'flashcard' });

        expect(stream.getState().data).toEqual([CARD_1]);
    });

    it('strips the markdown code fence before parsing', async () => {
        const fenced = '```json\n' + JSON.stringify([CARD_1]) + '\n```';
        const fetchFn = fakeFetch(() => sseResponse([connected, delta(fenced.slice(0, 20)), delta(fenced.slice(20)), completed]));
        const stream = streamWith(fetchFn);

        await stream.execute({ content: 'text', type: 'flashcard' });

        expect(stream.getState().status).toBe('completed');
        expect(stream.getState().data).toEqual([CARD_1]);
    });

    it('does not JSON-parse the short summary', async () => {
        const html = '<p>Plants turn light into <b>sugar</b>.</p>';
        const fetchFn = fakeFetch(() => sseResponse([connected, delta(html.slice(0, 10)), delta(html.slice(10)), completed]));
        const onSuccess = vi.fn();
        const stream = streamWith(fetchFn, { onSuccess });

        await stream.execute({ content: 'text', type: 'short_summary' });

        expect(stream.getState().status).toBe('completed');
        expect(stream.getState().data).toBe(html);
        expect(stream.getState().items).toEqual([]);
        expect(onSuccess).toHaveBeenCalledWith(html);
    });

    it('parses an object reply (mind map) and has no items', async () => {
        const map = { title: 'Plants', children: [] };
        const fetchFn = fakeFetch(() => sseResponse([connected, delta(JSON.stringify(map)), completed]));
        const stream = streamWith(fetchFn);

        await stream.execute({ content: 'text', type: 'mindmap' });

        expect(stream.getState().data).toEqual(map);
        expect(stream.getState().items).toEqual([]);
    });

    it('turns a reply that fails the caller validation into an invalid_output error', async () => {
        const fetchFn = fakeFetch(() => sseResponse([connected, delta(JSON.stringify([CARD_1])), completed]));
        const onError = vi.fn();
        const stream = streamWith(fetchFn, {
            onError,
            validateGeneratedData: () => ({ ok: false, error: new Error('Not the right shape') }),
        });

        await stream.execute({ content: 'text', type: 'flashcard' });

        expect(stream.getState().status).toBe('error');
        expect(stream.getState().error).toEqual({ message: 'Not the right shape', code: 'invalid_output' });
        expect(stream.getState().items).toEqual([CARD_1]);
    });
});

describe('a failed stream', () => {
    it('surfaces the message and the code of the error packet, and keeps the complete items', async () => {
        const partial = JSON.stringify([CARD_1, CARD_2]).slice(0, -12); // second card cut off
        const onError = vi.fn();
        const fetchFn = fakeFetch(() => sseResponse([connected, delta(partial), failed('Rate limit reached', 'usage_limit')]));
        const stream = streamWith(fetchFn, { onError });

        await stream.execute({ content: 'text', type: 'flashcard' });

        const state = stream.getState();
        expect(state.status).toBe('error');
        expect(state.error).toEqual({ message: 'Rate limit reached', code: 'usage_limit' });
        expect(onError).toHaveBeenCalledWith({ message: 'Rate limit reached', code: 'usage_limit' });
        expect(state.items).toEqual([CARD_1]);
        expect(state.text).toBe(partial);
        expect(state.data).toBeNull();
    });

    it.each(['no_provider', 'signin_required', 'usage_limit', 'context_too_long', 'invalid_output', 'provider_error'])(
        'passes the %s code through',
        async (code) => {
            const fetchFn = fakeFetch(() => sseResponse([connected, failed('x', code)]));
            const stream = streamWith(fetchFn);
            await stream.execute({ content: 'text', type: 'flashcard' });
            expect(stream.getState().error?.code).toBe(code);
        },
    );

    it('treats an unknown code as provider_error', async () => {
        const fetchFn = fakeFetch(() => sseResponse([connected, failed('x', 'something_new')]));
        const stream = streamWith(fetchFn);
        await stream.execute({ content: 'text', type: 'flashcard' });
        expect(stream.getState().error?.code).toBe('provider_error');
    });

    it('does not retry after an error packet: one request, and the stream ends', async () => {
        const fetchFn = fakeFetch(() => sseResponse([connected, failed('Boom', 'provider_error')], { end: false }));
        const stream = streamWith(fetchFn);

        await stream.execute({ content: 'text', type: 'flashcard' });
        await settle();

        expect(fetchFn).toHaveBeenCalledTimes(1);
        expect(stream.getState().status).toBe('error');
    });

    it('does not retry when the connection drops before the end: connection_lost, one request', async () => {
        const fetchFn = fakeFetch(() => sseResponse([connected, delta('[{"q":"a"')]));
        const stream = streamWith(fetchFn);

        await stream.execute({ content: 'text', type: 'flashcard' });
        await settle();

        expect(fetchFn).toHaveBeenCalledTimes(1);
        expect(stream.getState().error?.code).toBe('connection_lost');
    });

    it('does not retry when the request itself fails', async () => {
        const fetchFn = vi.fn(async () => {
            throw new TypeError('Failed to fetch');
        });
        const stream = streamWith(fetchFn as never);

        await stream.execute({ content: 'text', type: 'flashcard' });
        await settle();

        expect(fetchFn).toHaveBeenCalledTimes(1);
        expect(stream.getState().error).toEqual({ message: 'Failed to fetch', code: 'connection_lost' });
    });

    it('reports the message of a refused request (HTTP 400) as request_failed', async () => {
        const fetchFn = fakeFetch(
            () => new Response(JSON.stringify({ message: 'Unsupported type "x"' }), { status: 400 }),
        );
        const stream = streamWith(fetchFn);

        await stream.execute({ content: 'text', type: 'x' });

        expect(stream.getState().error).toEqual({ message: 'Unsupported type "x"', code: 'request_failed' });
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it('fails with invalid_output when the completed reply cannot be read', async () => {
        const fetchFn = fakeFetch(() => sseResponse([connected, delta('not json at all'), completed]));
        const stream = streamWith(fetchFn);

        await stream.execute({ content: 'text', type: 'flashcard' });

        expect(stream.getState().error?.code).toBe('invalid_output');
    });
});

describe('stop and retry', () => {
    it('stop ends the request and keeps the complete items and the text', async () => {
        const partial = JSON.stringify([CARD_1, CARD_2]).slice(0, -12);
        const onError = vi.fn();
        const onStop = vi.fn();
        const fetchFn = fakeFetch((signal) => sseResponse([connected, delta(partial)], { end: false, signal }));
        const stream = streamWith(fetchFn, { onError, onStop });

        const running = stream.execute({ content: 'text', type: 'flashcard' });
        await vi.waitFor(() => expect(stream.getState().items).toHaveLength(1));
        expect(stream.isRunning()).toBe(true);

        stream.stop();
        await running;

        const state = stream.getState();
        expect(state.status).toBe('stopped');
        expect(state.items).toEqual([CARD_1]);
        expect(state.text).toBe(partial);
        expect(state.error).toBeNull();
        expect(onError).not.toHaveBeenCalled();
        expect(onStop).toHaveBeenCalledTimes(1);
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it('stop before the first byte also ends cleanly', async () => {
        const fetchFn = vi.fn((_url: unknown, init?: RequestInit) =>
            new Promise<Response>((_resolve, reject) =>
                init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))),
            ),
        );
        const onError = vi.fn();
        const stream = streamWith(fetchFn as never, { onError });

        const running = stream.execute({ content: 'text', type: 'flashcard' });
        stream.stop();
        await running;

        expect(stream.getState().status).toBe('stopped');
        expect(onError).not.toHaveBeenCalled();
    });

    it('retry sends the last request once more, only when called', async () => {
        const fetchFn = fakeFetch(
            () => sseResponse([connected, failed('Boom', 'provider_error')]),
            () => sseResponse([connected, delta(JSON.stringify([CARD_1])), completed]),
        );
        const stream = streamWith(fetchFn);
        const request = { content: 'text', type: 'flashcard', options: { commonGenerateOptions: { numberOfItem: 3 } } };

        await stream.execute(request as never);
        await settle();
        expect(fetchFn).toHaveBeenCalledTimes(1);

        await stream.retry();

        expect(fetchFn).toHaveBeenCalledTimes(2);
        expect(bodyOf(fetchFn, 1)).toEqual(bodyOf(fetchFn, 0));
        expect(stream.getState().status).toBe('completed');
        expect(stream.getState().error).toBeNull();
    });

    it('a new execute replaces a running one: the old reply is never mixed in', async () => {
        const fetchFn = fakeFetch(
            (signal) => sseResponse([connected, delta('[{"q":"old"')], { end: false, signal }),
            () => sseResponse([connected, delta(JSON.stringify([CARD_2])), completed]),
        );
        const stream = streamWith(fetchFn);

        const first = stream.execute({ content: 'one', type: 'flashcard' });
        await vi.waitFor(() => expect(stream.getState().text).toContain('old'));
        await stream.execute({ content: 'two', type: 'flashcard' });
        await first;

        expect(fetchFn).toHaveBeenCalledTimes(2);
        expect(stream.getState().data).toEqual([CARD_2]);
        expect(stream.getState().text).not.toContain('old');
    });

    it('dispose ends the request silently', async () => {
        const onError = vi.fn();
        const fetchFn = fakeFetch((signal) => sseResponse([connected, delta('[{"q":"a"')], { end: false, signal }));
        const stream = streamWith(fetchFn, { onError });

        const running = stream.execute({ content: 'text', type: 'flashcard' });
        await vi.waitFor(() => expect(stream.getState().text).not.toBe(''));
        stream.dispose();
        await running;

        expect(onError).not.toHaveBeenCalled();
        expect(stream.getState().status).toBe('streaming');
    });
});

describe('createSseParser', () => {
    it('joins multi-line data, ignores comments and accepts CRLF', () => {
        const seen: string[] = [];
        const parser = createSseParser((data) => seen.push(data));

        parser.feed(': keep-alive\r\n\r\ndata: a\r\ndata: b\r\n\r\ndata:c\n\n');
        parser.feed('data: tail');
        parser.flush();

        expect(seen).toEqual(['a\nb', 'c', 'tail']);
    });
});

describe('code fences', () => {
    it('strips a complete fence, an opening-only fence and leaves plain text alone', () => {
        expect(stripCodeFences('```json\n[1]\n```')).toBe('[1]');
        expect(stripCodeFences('```\n[1]\n```\n')).toBe('[1]');
        expect(stripCodeFences('```json\n[{"q":')).toBe('[{"q":');
        expect(stripCodeFences('  [1]  ')).toBe('[1]');
    });

    it('extracts complete items from a fenced partial reply', () => {
        expect(extractCompleteItems('```json\n[{"q":"a","a":"b"},{"q":"c"')).toEqual([{ q: 'a', a: 'b' }]);
        expect(extractCompleteItems('<p>summary</p>')).toEqual([]);
    });
});
