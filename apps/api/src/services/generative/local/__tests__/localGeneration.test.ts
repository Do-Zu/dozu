/* eslint-disable no-undef */
import { generateContentLocally, LocalGenerationError } from '../localGeneration.service';
import { ProviderError, StructuredOutputError, type LlmClient } from '@/ai';

const cards = [{ q: 'Q', a: 'A', type: 'term' }];
const config = { temperature: 0.6, max_tokens: 120000, top_p: 0.7 };

const clientReturning = (data: unknown) => {
    const generate = jest.fn().mockResolvedValue({ data, rawText: JSON.stringify(data) });
    return { generate, client: { generate, stream: jest.fn() } as unknown as LlmClient };
};

describe('generateContentLocally', () => {
    it('asks the Learner’s Provider for the type and returns the validated data with the raw text', async () => {
        const { client, generate } = clientReturning(cards);

        const result = await generateContentLocally(
            { jobId: 'j1', content: 'Photosynthesis', type: 'FLASH_CARD', config },
            client
        );

        expect(result).toMatchObject({ jobId: 'j1', data: cards, rawText: JSON.stringify(cards) });
        expect(generate).toHaveBeenCalledWith('FLASH_CARD', expect.stringContaining('Photosynthesis'), {
            temperature: 0.6,
            topP: 0.7,
            maxOutputTokens: 120000,
        });
    });

    it('uses the model the Learner chose for this request', async () => {
        const { client, generate } = clientReturning(cards);
        const model = { connectionId: 'ollama', modelId: 'llama3' };

        await generateContentLocally(
            { jobId: 'j1', content: 'c', type: 'FLASH_CARD', config, options: { model } },
            client
        );

        expect(generate.mock.calls[0][2]).toMatchObject({ selection: model });
    });

    it('asks for the output tokens the job config sets, and leaves the ceiling of each model to the client', async () => {
        const { client, generate } = clientReturning(cards);

        await generateContentLocally({ jobId: 'j1', content: 'c', type: 'FLASH_CARD', config }, client);

        expect(generate.mock.calls[0][2]).toMatchObject({ maxOutputTokens: 120000 });
    });

    it('rejects a request with missing parts as a bad request', async () => {
        const { client } = clientReturning(cards);

        await expect(
            generateContentLocally({ jobId: '', content: 'c', type: 'FLASH_CARD', config }, client)
        ).rejects.toMatchObject({
            name: 'LocalGenerationError',
            statusCode: 400,
        });
    });

    it('keeps the HTTP status of a Provider failure, so a 429 is still seen as rate limiting', async () => {
        const client = {
            generate: jest.fn().mockRejectedValue(new ProviderError('slow down', 429)),
        } as unknown as LlmClient;

        await expect(
            generateContentLocally({ jobId: 'j', content: 'c', type: 'FLASH_CARD', config }, client)
        ).rejects.toMatchObject({
            statusCode: 429,
            message: 'slow down',
        });
    });

    it('fails the job, with a clear message, when the model never produced the format', async () => {
        const client = {
            generate: jest
                .fn()
                .mockRejectedValue(
                    new StructuredOutputError('does not match the flashcards format', 'oops', ['(root): bad'])
                ),
        } as unknown as LlmClient;

        const failure = generateContentLocally({ jobId: 'j', content: 'c', type: 'FLASH_CARD', config }, client);

        await expect(failure).rejects.toBeInstanceOf(LocalGenerationError);
        await expect(failure).rejects.toThrow('does not match the flashcards format');
    });
});
