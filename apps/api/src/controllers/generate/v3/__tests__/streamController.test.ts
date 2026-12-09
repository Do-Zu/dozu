/* eslint-disable no-undef */
/** The SSE the web client reads: a "connected" packet, one per delta, then "completed" or "error". */
const generative: Record<string, jest.Mock> = { streamGenerateContent: jest.fn() };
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

    it('starts nothing and reports an error packet when the chosen model is malformed', async () => {
        generative.streamGenerateContent.mockClear();
        const { res, packets } = fakeResponse();
        const bad = {
            body: { content: 'c', type: 'flashcard', options: { model: { connectionId: 'only-one-half' } } },
        } as never;

        await generateController.streamGenerateContent(bad, res as never);

        expect(generative.streamGenerateContent).not.toHaveBeenCalled();
        expect(packets().pop()).toMatchObject({ status: 'error', message: expect.stringContaining('model') });
    });
});

describe('the model choice that travels on', () => {
    const withExtras = {
        body: {
            content: 'c',
            type: 'flashcard',
            options: { model: { connectionId: 'a', modelId: 'b', apiKey: 'sk-secret' } },
        },
    } as never;

    it('keeps only connectionId and modelId when streaming', async () => {
        generative.streamGenerateContent.mockClear().mockImplementation(async function* () {});

        await generateController.streamGenerateContent(withExtras, fakeResponse().res as never);

        expect(generative.streamGenerateContent.mock.calls[0][0].options.model).toEqual({
            connectionId: 'a',
            modelId: 'b',
        });
    });

    it('keeps only connectionId and modelId in the queued job', async () => {
        const register = jest.fn().mockResolvedValue({ status: 'queued' });
        generative.registerGenerateContentByLLM = register;
        const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as never;

        await generateController.generateContent(withExtras, res);

        expect(register.mock.calls[0][0].options.model).toEqual({ connectionId: 'a', modelId: 'b' });
    });
});

describe('POST /generate/v3/text/llm', () => {
    it('refuses a malformed model choice before it registers a job', async () => {
        const register = jest.fn();
        generative.registerGenerateContentByLLM = register;
        const bad = { body: { content: 'c', type: 'flashcard', options: { model: { modelId: 'x' } } } } as never;

        await expect(generateController.generateContent(bad, {} as never)).rejects.toMatchObject({ statusCode: 400 });
        expect(register).not.toHaveBeenCalled();
    });
});
