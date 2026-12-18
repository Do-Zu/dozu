/* eslint-disable @typescript-eslint/naming-convention */
import { describe, expect, it, vi } from 'vitest';
import { createGenerateStream } from '../generateStream';
import { hasGenerationEnded, regenerateRequest, validateRegeneratedItems } from '../regenerateFromExisting';

const URL = 'http://local/api/generate/v4/stream';
const packet = (p: object) => `data: ${JSON.stringify(p)}\n\n`;
const QUESTION = { q: 'What is 2+2?', o: ['3', '4'], idx: 1, type: 'single', hint: '', explain: '' };

const reply = (...chunks: string[]) => {
    const encoder = new TextEncoder();
    return new Response(
        new ReadableStream<Uint8Array>({
            start(controller) {
                chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
                controller.close();
            },
        }),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
    );
};

const streamFor = (fetchFn: ReturnType<typeof vi.fn>) =>
    createGenerateStream<object[]>({
        url: URL,
        fetch: fetchFn as unknown as typeof fetch,
        callbacks: () => ({ validateGeneratedData: validateRegeneratedItems }),
    });

const CONTENT = JSON.stringify({ source: 'FLASH_CARD', topicId: 1, flashcards: [{ q: 'a', a: 'b' }] });

describe('regenerating from existing content goes to the v4 stream', () => {
    it('sends the content as text with its type, and no v3 `method`', async () => {
        const fetchFn = vi.fn(async () =>
            reply(
                packet({ status: 'connected' }),
                packet({ status: 'connected', data: JSON.stringify([QUESTION]) }),
                packet({ status: 'completed' }),
            ),
        );
        const stream = streamFor(fetchFn);

        await stream.execute(regenerateRequest(CONTENT, 'quiz'));

        expect(fetchFn).toHaveBeenCalledTimes(1);
        const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
        expect(url).toContain('/generate/v4/stream');
        expect(JSON.parse(String(init.body))).toEqual({ content: CONTENT, type: 'quiz' });
        expect(stream.getState().status).toBe('completed');
        expect(stream.getState().data).toEqual([QUESTION]);
    });

    it('turns a provider error into an error state, once, without sending the request again', async () => {
        const fetchFn = vi.fn(async () =>
            reply(
                packet({ status: 'connected' }),
                packet({ status: 'error', message: 'Rate limited', code: 'usage_limit' }),
            ),
        );
        const stream = streamFor(fetchFn);

        await stream.execute(regenerateRequest(CONTENT, 'quiz'));

        expect(fetchFn).toHaveBeenCalledTimes(1);
        expect(stream.getState().status).toBe('error');
        expect(stream.getState().error).toEqual({ message: 'Rate limited', code: 'usage_limit' });
        expect(stream.getState().data).toBeNull();
    });

    it('stops on request and keeps the questions that had arrived', async () => {
        const encoder = new TextEncoder();
        const fetchFn = vi.fn(async (_url: unknown, init?: RequestInit) => {
            const body = new ReadableStream<Uint8Array>({
                start(controller) {
                    controller.enqueue(encoder.encode(packet({ status: 'connected' })));
                    controller.enqueue(
                        encoder.encode(packet({ status: 'connected', data: `[${JSON.stringify(QUESTION)},{"q":"half` })),
                    );
                    init?.signal?.addEventListener('abort', () =>
                        controller.error(new DOMException('Aborted', 'AbortError')),
                    );
                },
            });
            return new Response(body, { status: 200 });
        });
        const stream = streamFor(fetchFn);

        const done = stream.execute(regenerateRequest(CONTENT, 'quiz'));
        await vi.waitFor(() => expect(stream.getState().items).toHaveLength(1));
        stream.stop();
        await done;

        expect(stream.getState().status).toBe('stopped');
        expect(stream.getState().items).toEqual([QUESTION]);
        expect(stream.getState().data).toBeNull();
    });
});

describe('the reply of a regeneration', () => {
    it('must be a non-empty list', () => {
        expect(validateRegeneratedItems([QUESTION]).ok).toBe(true);
        expect(validateRegeneratedItems([]).ok).toBe(false);
        expect(validateRegeneratedItems({ not: 'a list' } as unknown as object[]).ok).toBe(false);
    });
});

describe('a screen waiting for a regeneration', () => {
    it('stops waiting when it completed, failed or was stopped, not before', () => {
        for (const status of ['completed', 'error', 'stopped'] as const) expect(hasGenerationEnded(status)).toBe(true);
        for (const status of ['idle', 'connecting', 'streaming'] as const) expect(hasGenerationEnded(status)).toBe(false);
    });
});
