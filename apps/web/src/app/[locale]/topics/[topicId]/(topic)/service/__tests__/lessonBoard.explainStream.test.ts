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

describe('explainStream: the questions that come after the end', () => {
    const question = (name: string, stepNumber = 1) => ({ ask: `Which part is ${name}?`, answer: name, why: `${name} is why.`, help: { step: stepNumber, sentence: 1 } });
    const questionPacket = (index: unknown, given: unknown) => packet({ status: 'connected', event: 'question', index, question: given });

    /** A response whose body stays open until the test ends it, and what the reader has asked for. */
    const controlled = () => {
        const encoder = new TextEncoder();
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        let cancelled = false;
        const response = new Response(
            new ReadableStream<Uint8Array>({
                start(c) {
                    controller = c;
                },
                cancel() {
                    cancelled = true;
                },
            }),
            { status: 200 },
        );
        return {
            response,
            send: (text: string) => controller.enqueue(encoder.encode(text)),
            end: () => controller.close(),
            fail: (error: unknown) => controller.error(error),
            cancelled: () => cancelled,
        };
    };

    const collect = async (response: Response, signal: AbortSignal = new AbortController().signal) => {
        const events: ExplainEvent[] = [];
        const fetcher = vi.fn(async () => response) as unknown as typeof fetch;
        let failure: unknown;
        try {
            for await (const event of explainStream(body, signal, { url: '/x', fetch: fetcher })) events.push(event);
        } catch (error) {
            failure = error;
        }
        return { events, failure };
    };

    it('keeps reading after the end and gives each question with its step', async () => {
        const text = wire + questionPacket(0, question('A', 1)) + questionPacket(1, question('B', 2));
        const { events, failure } = await collect(respond([text]));
        expect(failure).toBeUndefined();
        expect(events.map((e) => e.type)).toEqual(['plan', 'step', 'step', 'done', 'question', 'question']);
        expect(events[4]).toEqual({ type: 'question', index: 0, question: question('A', 1) });
        expect(events[5]).toEqual({ type: 'question', index: 1, question: question('B', 2) });
    });

    it('gives the end at once, before the connection has anything more to say, and does not close it', async () => {
        const wireBody = controlled();
        const signal = new AbortController();
        const fetcher = vi.fn(async () => wireBody.response) as unknown as typeof fetch;
        const iterator = explainStream(body, signal.signal, { url: '/x', fetch: fetcher });
        wireBody.send(wire);
        const seen: ExplainEvent[] = [];
        for (let i = 0; i < 4; i++) seen.push((await iterator.next()).value as ExplainEvent);
        expect(seen.map((e) => e.type)).toEqual(['plan', 'step', 'step', 'done']);
        expect(wireBody.cancelled()).toBe(false);
        // the question is read later, from the same connection
        const next = iterator.next();
        wireBody.send(questionPacket(1, question('B', 2)));
        expect((await next).value).toEqual({ type: 'question', index: 1, question: question('B', 2) });
        wireBody.end();
        expect((await iterator.next()).done).toBe(true);
    });

    it('reads a question whose packet is cut between chunks', async () => {
        const text = wire + questionPacket(0, question('A', 1));
        for (let cut = wire.length - 5; cut < text.length; cut += 9) {
            const { events, failure } = await collect(respond([text.slice(0, cut), text.slice(cut)]));
            expect(failure).toBeUndefined();
            expect(events.map((e) => e.type)).toEqual(['plan', 'step', 'step', 'done', 'question']);
        }
    });

    it('ignores a question that is not whole, whose step is not a number from 0, or that arrives before the end', async () => {
        const early = questionPacket(0, question('Early'));
        const text =
            early +
            wire +
            questionPacket(0, { ask: 'Which?' }) +
            questionPacket(0, null) +
            questionPacket(0, { ...question('A'), help: { step: 'one', sentence: 1 } }) +
            questionPacket(-1, question('A')) +
            questionPacket(0.5, question('A')) +
            questionPacket('0', question('A')) +
            questionPacket(undefined, question('A')) +
            'data: {not json}\n\n' +
            questionPacket(1, question('B', 2));
        const { events, failure } = await collect(respond([text]));
        expect(failure).toBeUndefined();
        expect(events.map((e) => e.type)).toEqual(['plan', 'step', 'step', 'done', 'question']);
        expect(events[4]).toEqual({ type: 'question', index: 1, question: question('B', 2) });
    });

    it('does not fail on an error packet after the end, and still gives the question that came before it', async () => {
        const text = wire + questionPacket(0, question('A')) + packet({ status: 'error', message: 'The provider stopped.', code: 'provider_error' }) + questionPacket(1, question('B', 2));
        const { events, failure } = await collect(respond([text]));
        expect(failure).toBeUndefined();
        expect(events.map((e) => e.type)).toEqual(['plan', 'step', 'step', 'done', 'question', 'question']);
    });

    it('does not fail when the connection fails after the end', async () => {
        const wireBody = controlled();
        const done = collect(wireBody.response);
        wireBody.send(wire + questionPacket(0, question('A')));
        await new Promise((resolve) => setTimeout(resolve, 0));
        wireBody.fail(new TypeError('network error'));
        const { events, failure } = await done;
        expect(failure).toBeUndefined();
        expect(events.map((e) => e.type)).toEqual(['plan', 'step', 'step', 'done', 'question']);
    });

    it('does not fail when the connection closes in the middle of a question after the end', async () => {
        const text = wire + questionPacket(0, question('A'));
        const { events, failure } = await collect(respond([text.slice(0, text.length - 12)]));
        expect(failure).toBeUndefined();
        expect(events.map((e) => e.type)).toEqual(['plan', 'step', 'step', 'done']);
    });

    it('ends quietly when the signal is closed while it waits for a question', async () => {
        const wireBody = controlled();
        const abort = new AbortController();
        const fetcher = vi.fn(async () => wireBody.response) as unknown as typeof fetch;
        const events: ExplainEvent[] = [];
        const reading = (async () => {
            for await (const event of explainStream(body, abort.signal, { url: '/x', fetch: fetcher })) events.push(event);
        })();
        wireBody.send(wire);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(events.map((e) => e.type)).toEqual(['plan', 'step', 'step', 'done']);
        abort.abort();
        wireBody.fail(new DOMException('Aborted', 'AbortError'));
        await expect(reading).resolves.toBeUndefined();
    });

    it('still fails with the error of the Local Service when the error comes before the end, and reads nothing after it', async () => {
        const text =
            packet({ status: 'connected', event: 'plan', title: 't', steps: ['First'] }) +
            packet({ status: 'error', message: 'The provider stopped.', code: 'provider_error' }) +
            packet({ status: 'completed', outcome: 'complete', steps: 0 }) +
            questionPacket(0, question('A'));
        const { events, failure } = await collect(respond([text]));
        expect(events.map((e) => e.type)).toEqual(['plan']);
        expect(failure).toBeInstanceOf(LessonBoardRequestError);
        expect(failure).toMatchObject({ errorCode: 'provider_error', message: 'The provider stopped.' });
    });

    it('still fails when the connection fails or closes before the end', async () => {
        const wireBody = controlled();
        const failing = collect(wireBody.response);
        wireBody.send(packet({ status: 'connected', event: 'plan', title: 't', steps: ['First'] }));
        await new Promise((resolve) => setTimeout(resolve, 0));
        wireBody.fail(new TypeError('network error'));
        const { events, failure } = await failing;
        expect(events.map((e) => e.type)).toEqual(['plan']);
        expect(failure).toBeInstanceOf(TypeError);

        const closed = await collect(respond([packet({ status: 'connected', event: 'plan', title: 't', steps: ['First'] })]));
        expect(closed.failure).toBeInstanceOf(LessonBoardRequestError);
    });

    it('sends the choice about questions in the body as it is given', async () => {
        for (const questions of [true, false]) {
            const fetcher = vi.fn(async () => respond([wire])) as unknown as typeof fetch;
            for await (const event of explainStream({ ...body, questions }, new AbortController().signal, { url: '/x', fetch: fetcher })) void event;
            const [, init] = (fetcher as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
            expect(JSON.parse(init.body as string).questions).toBe(questions);
        }
    });
});
