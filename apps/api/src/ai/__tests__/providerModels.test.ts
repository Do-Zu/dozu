/* eslint-disable no-undef */
import { listProviderModels } from '../providerModels';
import type { ProviderConnection } from '../types';

const fetchReturning = (body: unknown, status = 200) =>
    jest
        .fn()
        .mockResolvedValue({
            ok: status < 400,
            status,
            json: async () => body,
            text: async () => JSON.stringify(body),
        });

const connection = (over: Partial<ProviderConnection>): ProviderConnection => ({
    id: 'c',
    kind: 'openai',
    apiKey: 'sk-test',
    ...over,
});

describe('listProviderModels', () => {
    it('leaves out models that cannot chat: embeddings, speech, images, moderation', async () => {
        const chat = ['gpt-5', 'gpt-4o-search-preview', 'llama3.2-vision', 'qwen2.5:7b', 'llava'];
        const other = [
            'text-embedding-3-small',
            'nomic-embed-text:latest',
            'embeddinggemma',
            'all-minilm:latest',
            'bge-m3',
            'tts-1',
            'gpt-4o-mini-transcribe',
            'whisper-1',
            'gpt-4o-audio-preview',
            'gpt-realtime',
            'dall-e-3',
            'gpt-image-1',
            'sora-2',
            'omni-moderation-latest',
            'davinci-002',
        ];
        const fetch = fetchReturning({ data: [...chat, ...other].map(id => ({ id })) });

        const models = await listProviderModels(connection({ kind: 'openai' }), fetch);

        expect(models.map(model => model.id)).toEqual(chat);
    });

    it('reads the model list of an OpenAI-compatible runner at its own address, with no key when it has none', async () => {
        const fetch = fetchReturning({ data: [{ id: 'llama3' }, { id: 'qwen2.5' }] });

        const models = await listProviderModels(
            connection({ kind: 'openai-compatible', baseUrl: 'http://localhost:11434/v1/', apiKey: undefined }),
            fetch
        );

        expect(models).toEqual([{ id: 'llama3' }, { id: 'qwen2.5' }]);
        expect(fetch).toHaveBeenCalledWith('http://localhost:11434/v1/models', { headers: {}, redirect: 'error' });
    });

    it('sends the key as a bearer token to OpenAI and OpenRouter', async () => {
        const fetch = fetchReturning({ data: [{ id: 'gpt-x' }] });

        await listProviderModels(connection({ kind: 'openai' }), fetch);
        await listProviderModels(connection({ kind: 'openrouter' }), fetch);

        expect(fetch).toHaveBeenNthCalledWith(1, 'https://api.openai.com/v1/models', {
            headers: { Authorization: 'Bearer sk-test' },
            redirect: 'error',
        });
        expect(fetch).toHaveBeenNthCalledWith(2, 'https://openrouter.ai/api/v1/models', {
            headers: { Authorization: 'Bearer sk-test' },
            redirect: 'error',
        });
    });

    it('asks Anthropic with its own headers and keeps the display name', async () => {
        const fetch = fetchReturning({ data: [{ id: 'claude-x', display_name: 'Claude X' }] });

        const models = await listProviderModels(connection({ kind: 'anthropic' }), fetch);

        expect(models).toEqual([{ id: 'claude-x', label: 'Claude X' }]);
        expect(fetch).toHaveBeenCalledWith('https://api.anthropic.com/v1/models', {
            headers: { 'x-api-key': 'sk-test', 'anthropic-version': '2023-06-01' },
            redirect: 'error',
        });
    });

    it('reads Gemini models that can generate text, without the "models/" prefix', async () => {
        const fetch = fetchReturning({
            models: [
                { name: 'models/gemini-x', displayName: 'Gemini X', supportedGenerationMethods: ['generateContent'] },
                { name: 'models/embed-x', supportedGenerationMethods: ['embedContent'] },
            ],
        });

        const models = await listProviderModels(connection({ kind: 'google' }), fetch);

        expect(models).toEqual([{ id: 'gemini-x', label: 'Gemini X' }]);
        expect(fetch).toHaveBeenCalledWith('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
            headers: { 'x-goog-api-key': 'sk-test' },
            redirect: 'error',
        });
    });

    it('asks a key function for the key', async () => {
        const fetch = fetchReturning({ data: [] });

        await listProviderModels(connection({ apiKey: async () => 'fresh-token' }), fetch);

        expect(fetch.mock.calls[0][1]).toEqual({
            headers: { Authorization: 'Bearer fresh-token' },
            redirect: 'error',
        });
    });

    it('fails with the HTTP status when the provider refuses, and never repeats the key', async () => {
        const fetch = fetchReturning({ error: 'bad key sk-test' }, 401);

        await expect(listProviderModels(connection({}), fetch)).rejects.toMatchObject({
            name: 'ProviderError',
            providerStatus: 401,
            statusCode: 502,
        });
        await expect(listProviderModels(connection({}), fetch)).rejects.not.toThrow(/sk-test/);
    });

    it('never follows a redirect, so a key header cannot be carried to another host', async () => {
        const fetch = fetchReturning({ data: [] });

        await listProviderModels(connection({}), fetch);

        expect(fetch.mock.calls[0][1]).toMatchObject({ redirect: 'error' });
    });

    it('reports a refused redirect as the provider being unreachable, without the key', async () => {
        const fetch = jest.fn().mockRejectedValue(new TypeError('fetch failed: unexpected redirect sk-test'));

        const failure = listProviderModels(connection({}), fetch);

        await expect(failure).rejects.toMatchObject({ name: 'ProviderError', statusCode: 502 });
        await expect(failure).rejects.not.toThrow(/sk-test/);
    });

    it('needs an address for an OpenAI-compatible connection', async () => {
        await expect(listProviderModels(connection({ kind: 'openai-compatible' }), fetchReturning({}))).rejects.toThrow(
            /address/i
        );
    });
});
