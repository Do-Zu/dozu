import { generateText, Output } from 'ai';
import { openai } from '../providers/openai';
import { boardSchema } from '../schemas';

describe('the response schema sent to OpenAI', () => {
    const realFetch = globalThis.fetch;
    afterEach(() => {
        globalThis.fetch = realFetch;
    });

    it('is not strict, because a format that keeps unknown keys is refused in strict mode', async () => {
        const bodies: string[] = [];
        globalThis.fetch = jest.fn(async (_url: unknown, init?: { body?: unknown }) => {
            bodies.push(String(init?.body));
            return new Response('{"error":{"message":"stop here"}}', { status: 400 });
        }) as unknown as typeof fetch;

        const model = await openai.createModel({ connectionId: 1, apiKey: 'test-key' } as never, 'gpt-5-mini');
        await expect(
            generateText({ model, prompt: 'a board', output: Output.object({ schema: boardSchema as never }), maxRetries: 0 })
        ).rejects.toThrow();

        const format = JSON.parse(bodies[0]).text.format;
        expect(format.type).toBe('json_schema');
        expect(format.strict).toBe(false);
    });
});
