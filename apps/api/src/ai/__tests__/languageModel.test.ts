/* eslint-disable no-undef */
import { createLanguageModel, defaultCapabilities } from '../languageModel';
import type { ProviderConnection } from '../types';

const connection = (over: Partial<ProviderConnection>): ProviderConnection => ({
    id: 'c1',
    kind: 'openai',
    apiKey: 'test-key',
    ...over,
});

describe('createLanguageModel', () => {
    it.each([
        ['openai', 'openai'],
        ['anthropic', 'anthropic'],
        ['google', 'google'],
        ['openrouter', 'openrouter'],
    ] as const)('builds a %s model for the model id it is given', async (kind, providerPrefix) => {
        const model = (await createLanguageModel(connection({ kind }), 'some-model')) as {
            modelId: string;
            provider: string;
        };

        expect(model.modelId).toBe('some-model');
        expect(model.provider.startsWith(providerPrefix)).toBe(true);
    });

    it('builds an openai-compatible model against the connection address, named after the connection', async () => {
        const model = (await createLanguageModel(
            connection({
                kind: 'openai-compatible',
                baseUrl: 'http://localhost:11434/v1',
                apiKey: undefined,
                id: 'ollama',
            }),
            'llama3'
        )) as { modelId: string; provider: string };

        expect(model.modelId).toBe('llama3');
        expect(model.provider.startsWith('ollama')).toBe(true);
    });

    it('refuses an openai-compatible connection that has no address', async () => {
        await expect(createLanguageModel(connection({ kind: 'openai-compatible' }), 'm')).rejects.toThrow(/address/i);
    });

    it('asks a key function for a fresh key on every model it builds', async () => {
        const apiKey = jest.fn().mockResolvedValue('fresh');

        await createLanguageModel(connection({ apiKey }), 'm');
        await createLanguageModel(connection({ apiKey }), 'm');

        expect(apiKey).toHaveBeenCalledTimes(2);
    });
});

describe('defaultCapabilities', () => {
    it('uses the schema strategy for hosted providers and the prompt strategy for local runners', () => {
        expect(defaultCapabilities(connection({ kind: 'anthropic' })).structured).toBe('schema');
        expect(defaultCapabilities(connection({ kind: 'openai-compatible', baseUrl: 'http://x' })).structured).toBe(
            'prompt'
        );
    });

    it('lets the connection override the strategy', () => {
        expect(defaultCapabilities(connection({ kind: 'openai-compatible', structured: 'json' })).structured).toBe(
            'json'
        );
    });

    it('caps output tokens for a hosted kind, so no request asks for more than a model can give', () => {
        for (const kind of ['openai', 'anthropic', 'google', 'openrouter'] as const) {
            expect(defaultCapabilities(connection({ kind })).maxOutputTokens).toBeGreaterThan(0);
        }
    });

    it('sets no cap for an OpenAI-compatible runner, because only the Learner knows what it can give', () => {
        expect(defaultCapabilities(connection({ kind: 'openai-compatible' })).maxOutputTokens).toBeUndefined();
    });
});
