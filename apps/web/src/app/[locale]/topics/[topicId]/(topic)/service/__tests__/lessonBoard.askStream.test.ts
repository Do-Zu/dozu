import { describe, expect, it, vi } from 'vitest';
import { LessonBoardRequestError, type AskBody, type AskEvent } from '../../types/lessonBoard.type';
import { askStream } from '../lessonBoard.service';

const body: AskBody = { id: 'q1', question: 'Why?', facts: { circled: [], linked: [], notes: [] } };
const packet = (value: object) => `data: ${JSON.stringify(value)}\n\n`;

const wire =
    packet({ status: 'connected' }) +
    packet({ status: 'connected', data: 'The Driver asks first ' }) +
    packet({ status: 'connected', data: '[12:24]. ' }) +
    packet({ status: 'connected', event: 'light', partId: 'driver' }) +
    packet({ status: 'connected', event: 'offer' }) +
    packet({ status: 'completed', message: { id: 'q1-a', role: 'tutor', text: 'The Driver asks first [12:24]. ', sentAt: 1 } });

/** A response whose body arrives in the pieces given. */
const respond = (pieces: string[], init: ResponseInit = { status: 200 }) => {
    const encoder = new TextEncoder();
    return new Response(
        new ReadableStream({
            start(controller) {
                for (const piece of pieces) controller.enqueue(encoder.encode(piece));
                controller.close();
            },
        }),
        init,
    );
};

const run = async (response: Response) => {
    const events: AskEvent[] = [];
    const config = { url: '/x', fetch: vi.fn(async () => response) as unknown as typeof fetch };
    for await (const event of askStream(body, new AbortController().signal, config)) events.push(event);
    return events;
};

describe('askStream', () => {
    it('reads text, lit parts, the offer and the saved message', async () => {
        const events = await run(respond([wire]));
        expect(events.map((e) => e.type)).toEqual(['text', 'text', 'light', 'offer', 'done']);
        expect(events[0]).toEqual({ type: 'text', text: 'The Driver asks first ' });
        expect(events[2]).toEqual({ type: 'light', partId: 'driver' });
        expect(events[4]).toMatchObject({ type: 'done', message: { id: 'q1-a' } });
    });

    it('reads the same events whatever the chunk boundaries are, at every split position', async () => {
        const expected = await run(respond([wire]));
        for (let cut = 1; cut < wire.length; cut += 1) {
            expect(await run(respond([wire.slice(0, cut), wire.slice(cut)]))).toEqual(expected);
        }
    });

    it('keeps a letter of Vietnamese whole when its bytes are split between chunks', async () => {
        const text = packet({ status: 'connected', data: 'Đúng rồi, bộ điều khiển' }) + packet({ status: 'completed' });
        const bytes = new TextEncoder().encode(text);
        for (let cut = 1; cut < bytes.length; cut += 1) {
            const response = new Response(
                new ReadableStream({
                    start(controller) {
                        controller.enqueue(bytes.slice(0, cut));
                        controller.enqueue(bytes.slice(cut));
                        controller.close();
                    },
                }),
            );
            const events = await run(response);
            expect(events[0]).toEqual({ type: 'text', text: 'Đúng rồi, bộ điều khiển' });
        }
    });

    it('throws the error the Local Service sent, with its code', async () => {
        const response = respond([packet({ status: 'connected', data: 'Part ' }), packet({ status: 'error', message: 'Provider down', code: 'provider_error' })]);
        const seen: AskEvent[] = [];
        let caught: unknown;
        try {
            for await (const event of askStream(body, new AbortController().signal, { url: '/x', fetch: (async () => response) as unknown as typeof fetch })) seen.push(event);
        } catch (error) {
            caught = error;
        }
        expect(seen).toEqual([{ type: 'text', text: 'Part ' }]);
        expect(caught).toBeInstanceOf(LessonBoardRequestError);
        expect((caught as LessonBoardRequestError).errorCode).toBe('provider_error');
    });

    it('throws when the connection closes before the answer is complete', async () => {
        await expect(run(respond([packet({ status: 'connected', data: 'Half' })]))).rejects.toThrow(/closed/);
    });

    it('throws a refused request with its status, message and code', async () => {
        const response = new Response(JSON.stringify({ message: 'No provider', errorCode: 'no_provider' }), { status: 400 });
        await expect(run(response)).rejects.toMatchObject({ status: 400, errorCode: 'no_provider', message: 'No provider' });
    });

    it('sends the question as JSON and its own signal', async () => {
        const fetchSpy = vi.fn(async () => respond([packet({ status: 'completed' })]));
        const controller = new AbortController();
        for await (const event of askStream(body, controller.signal, { url: '/x', fetch: fetchSpy as unknown as typeof fetch, headers: () => ({ authorization: 'x' }) })) void event;
        const init = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
        expect(JSON.parse(init[1].body as string)).toEqual(body);
        expect(init[1].signal).toBe(controller.signal);
    });
});
