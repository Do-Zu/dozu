/* eslint-disable no-undef */
/** The SSE the web client reads: a "connected" packet, one per delta, then "completed" or "error". */
const generative = { streamGenerateContent: jest.fn() };
jest.mock('@/services/generative/v3/generative.service', () => ({ generativeService: generative }));

import { generateController } from '../generate.controller';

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
    const packets = () => written.map(line => JSON.parse(line.replace(/^data: /, '')));
    return { res, packets, close: () => listeners.close?.() };
}

const request = { body: { content: 'Plants make sugar', type: 'flashcard' } } as never;

describe('POST /generate/v3/llm/stream', () => {
    it('writes connected, one packet per delta, then completed', async () => {
        generative.streamGenerateContent.mockImplementation(async function* () {
            yield { status: 'connected', data: 'a' };
            yield { status: 'connected', data: 'b' };
        });
        const { res, packets } = fakeResponse();

        await generateController.streamGenerateContent(request, res as never);

        expect(packets()).toEqual([
            { status: 'connected' },
            { status: 'connected', data: 'a' },
            { status: 'connected', data: 'b' },
            { status: 'completed' },
        ]);
        expect(res.end).toHaveBeenCalled();
    });

    it('writes an error packet that says what went wrong', async () => {
        generative.streamGenerateContent.mockImplementation(async function* () {
            yield { status: 'connected', data: 'a' };
            throw new Error('the model reply does not match the flashcards format');
        });
        const { res, packets } = fakeResponse();

        await generateController.streamGenerateContent(request, res as never);

        expect(packets().pop()).toMatchObject({
            status: 'error',
            message: 'the model reply does not match the flashcards format',
        });
        expect(res.end).toHaveBeenCalled();
    });

    it('aborts the generation when the client goes away, so the Provider stops', async () => {
        let signal: AbortSignal | undefined;
        const fake = fakeResponse();
        generative.streamGenerateContent.mockImplementation(async function* (
            _payload: unknown,
            abortSignal: AbortSignal
        ) {
            signal = abortSignal;
            yield { status: 'connected', data: 'a' };
            fake.close();
            yield { status: 'connected', data: 'never written' };
        });

        await generateController.streamGenerateContent(request, fake.res as never);

        expect(signal?.aborted).toBe(true);
        expect(fake.packets().map(p => p.data)).not.toContain('never written');
    });
});
