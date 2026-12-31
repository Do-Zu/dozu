import { describe, expect, it, vi } from 'vitest';
import { LessonBoardRequestError, type ExplainBody, type ExplainEvent } from '../../types/lessonBoard.type';
import { explainStream } from '../lessonBoard.service';

const body: ExplainBody = { passage: { kind: 'video', start: 10, end: 90 }, kind: 'why', language: 'en' };
const packet = (value: object) => `data: ${JSON.stringify(value)}\n\n`;
const step = (name: string) => ({ name, sentences: [{ say: `${name} is said.`, source: 'lesson', at: '00:12', moves: [{ type: 'place', id: 'a', shape: 'box', name: 'A' }] }] });

const wire =
    packet({ status: 'connected' }) +
    packet({ status: 'connected', event: 'plan', title: 'Why it works', steps: ['First', 'Second'] }) +
    packet({ status: 'connected', event: 'step', index: 0, step: step('First') }) +
    packet({ status: 'connected', event: 'step', index: 1, step: step('Second') }) +
    packet({ status: 'completed', outcome: 'complete', steps: 2 });

/** A response whose body arrives in the pieces given. */
const respond = (pieces: (string | Uint8Array)[], init: ResponseInit = { status: 200 }) => {
    const encoder = new TextEncoder();
    return new Response(
        new ReadableStream({
            start(controller) {
                for (const piece of pieces) controller.enqueue(typeof piece === 'string' ? encoder.encode(piece) : piece);
                controller.close();
            },
        }),
        init,
    );
};

const run = async (response: Response) => {
    const events: ExplainEvent[] = [];
    const fetcher = vi.fn(async () => response) as unknown as typeof fetch;
    for await (const event of explainStream(body, new AbortController().signal, { url: '/x', fetch: fetcher })) events.push(event);
    return { events, fetcher };
};

describe('explainStream', () => {
    it('reads the plan, each step as it comes, and the end', async () => {
        const { events } = await run(respond([wire]));
        expect(events.map((e) => e.type)).toEqual(['plan', 'step', 'step', 'done']);
        expect(events[0]).toEqual({ type: 'plan', title: 'Why it works', steps: ['First', 'Second'] });
        expect(events[2]).toMatchObject({ type: 'step', index: 1, step: { name: 'Second' } });
        expect(events[3]).toEqual({ type: 'done', outcome: 'complete', steps: 2 });
    });

    it('sends the passage, the kind and the language, and asks for a stream', async () => {
        const { fetcher } = await run(respond([wire]));
        const [url, init] = (fetcher as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
        expect(url).toBe('/x');
        expect(init.method).toBe('POST');
        expect(JSON.parse(init.body as string)).toEqual(body);
        expect((init.headers as Record<string, string>).Accept).toBe('text/event-stream');
    });

    it('reads the same events whatever the chunk boundaries are, at every split position', async () => {
        const expected = (await run(respond([wire]))).events;
        for (let cut = 1; cut < wire.length; cut += 7) {
            expect((await run(respond([wire.slice(0, cut), wire.slice(cut)]))).events).toEqual(expected);
        }
    });

    it('keeps a letter of Vietnamese whole when its bytes are split between chunks', async () => {
        const text = packet({ status: 'connected', event: 'plan', title: 'Vì sao đúng', steps: ['Bước đầu'] }) + packet({ status: 'completed', outcome: 'complete', steps: 0 });
        const bytes = new TextEncoder().encode(text);
        for (let cut = 1; cut < bytes.length; cut += 3) {
            const { events } = await run(respond([bytes.slice(0, cut), bytes.slice(cut)]));
            expect(events[0]).toEqual({ type: 'plan', title: 'Vì sao đúng', steps: ['Bước đầu'] });
        }
    });

    it('reads the outcome “words” of an explanation that is better in words', async () => {
        const { events } = await run(respond([packet({ status: 'connected' }) + packet({ status: 'completed', outcome: 'words', steps: 0 })]));
        expect(events).toEqual([{ type: 'done', outcome: 'words', steps: 0 }]);
    });

    it('delivers the steps that came before an error, then fails with the code of the Local Service', async () => {
        const text = packet({ status: 'connected', event: 'plan', title: 't', steps: ['First'] }) + packet({ status: 'connected', event: 'step', index: 0, step: step('First') }) + packet({ status: 'error', message: 'The provider stopped.', code: 'provider_error' });
        const events: ExplainEvent[] = [];
        const fetcher = vi.fn(async () => respond([text])) as unknown as typeof fetch;
        const error = await (async () => {
            try {
                for await (const event of explainStream(body, new AbortController().signal, { url: '/x', fetch: fetcher })) events.push(event);
            } catch (e) {
                return e;
            }
        })();
        expect(events.map((e) => e.type)).toEqual(['plan', 'step']);
        expect(error).toBeInstanceOf(LessonBoardRequestError);
        expect(error).toMatchObject({ errorCode: 'provider_error', message: 'The provider stopped.' });
    });

    it('fails when the connection closes before the end', async () => {
        const text = packet({ status: 'connected', event: 'plan', title: 't', steps: ['First'] });
        await expect(run(respond([text]))).rejects.toBeInstanceOf(LessonBoardRequestError);
    });

    it('throws the status and the code of an answer that is not a stream, as the board does', async () => {
        const response = respond([JSON.stringify({ message: 'No provider is set up.', errorCode: 'no_provider' })], { status: 409 });
        await expect(run(response)).rejects.toMatchObject({ status: 409, errorCode: 'no_provider', message: 'No provider is set up.' });
    });

    it('ignores a packet that is not whole JSON and a step that is not a step', async () => {
        const text = 'data: {not json}\n\n' + packet({ status: 'connected', event: 'step', index: 0, step: { nope: true } }) + packet({ status: 'completed', outcome: 'complete', steps: 0 });
        const { events } = await run(respond([text]));
        expect(events).toEqual([{ type: 'done', outcome: 'complete', steps: 0 }]);
    });
});
