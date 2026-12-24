/* eslint-disable no-undef */
const service = { start: jest.fn() };
jest.mock('@/services/generative/v4/streamGeneration.service', () => ({ streamGenerationService: service }));

import { streamGeneration } from '../generate.controller';
import { BadRequest } from '@/core/error';
import { ProviderError, StructuredOutputError } from '@/ai/errors';

function fakeResponse() {
    const written: string[] = [];
    const listeners: Record<string, () => void> = {};
    const res = {
        writeHead: jest.fn(),
        write: jest.fn((chunk: string) => written.push(chunk)),
        end: jest.fn(),
        on: jest.fn((event: string, callback: () => void) => {
            listeners[event] = callback;
        }),
    };
    return {
        res,
        packets: () => written.map(line => JSON.parse(line.replace(/^data: /, ''))),
        close: () => listeners.close?.(),
    };
}

const request = { body: { content: 'Plants make sugar', type: 'flashcard', options: { a: 1 } } } as never;

describe('POST /generate/v4/stream', () => {
    it('is a server-sent-events stream: connected, one packet per delta, then completed', async () => {
        service.start.mockImplementation(async function* () {
            yield 'a';
            yield 'b';
        });
        const { res, packets } = fakeResponse();

        await streamGeneration(request, res as never);

        expect(res.writeHead).toHaveBeenCalledWith(
            200,
            expect.objectContaining({ 'Content-Type': 'text/event-stream' })
        );
        expect(packets()).toEqual([
            { status: 'connected' },
            { status: 'connected', data: 'a' },
            { status: 'connected', data: 'b' },
            { status: 'completed' },
        ]);
        expect(res.end).toHaveBeenCalled();
    });

    it('passes what the client sent to the service, with a signal that aborts when the client goes away', async () => {
        let signal: AbortSignal | undefined;
        const fake = fakeResponse();
        service.start.mockImplementation((_request: unknown, abortSignal: AbortSignal) => {
            signal = abortSignal;
            return (async function* () {
                yield 'a';
                fake.close();
                yield 'never written';
            })();
        });

        await streamGeneration(request, fake.res as never);

        expect(service.start).toHaveBeenCalledWith(
            { content: 'Plants make sugar', type: 'flashcard', options: { a: 1 } },
            expect.any(AbortSignal)
        );
        expect(signal?.aborted).toBe(true);
        expect(fake.packets().map(p => p.data)).not.toContain('never written');
    });

    it('rejects a bad request as an ordinary 400 error, before the stream starts', async () => {
        service.start.mockImplementation(() => {
            throw new BadRequest('Unsupported type');
        });
        const { res } = fakeResponse();

        await expect(streamGeneration(request, res as never)).rejects.toMatchObject({ statusCode: 400 });
        expect(res.writeHead).not.toHaveBeenCalled();
    });

    it('reports a failure in the middle of the stream as an error packet with its message', async () => {
        service.start.mockImplementation(async function* () {
            yield 'a';
            throw new Error('the model reply does not match the flashcards format');
        });
        const { res, packets } = fakeResponse();

        await streamGeneration(request, res as never);

        expect(packets().pop()).toEqual({
            status: 'error',
            message: expect.stringContaining('the model reply does not match the flashcards format'),
            code: 'provider_error',
        });
        expect(res.end).toHaveBeenCalled();
    });

    it.each([
        [new ProviderError('Rate limit reached', 429), 'usage_limit'],
        [new StructuredOutputError('bad shape', '', []), 'invalid_output'],
    ])('puts the stable code of the failure in the error packet (%#)', async (error, code) => {
        service.start.mockImplementation(async function* () {
            yield 'a';
            throw error;
        });
        const { res, packets } = fakeResponse();

        await streamGeneration(request, res as never);

        expect(packets().pop()).toEqual({ status: 'error', message: expect.stringContaining(error.message), code });
    });
});
