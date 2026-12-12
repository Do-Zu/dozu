/* eslint-disable no-undef */
import { z } from 'zod/v4';
import { createLanguageModel, defaultCapabilities } from '../languageModel';
import { listProviderModels } from '../providerModels';
import { generateStructured } from '../structured';
import { chatReply, fakeRunner, type RunnerRoute } from '../testing/fakeRunner';
import type { ProviderConnection } from '../types';

let runner: Awaited<ReturnType<typeof fakeRunner>>;
afterEach(async () => runner?.close());

const connect = async (routes: Record<string, RunnerRoute>): Promise<ProviderConnection> => {
    runner = await fakeRunner(routes);
    return { id: 'c', kind: 'ollama', baseUrl: `${runner.url}/v1` };
};

const listing = (...ids: string[]) => ({ object: 'list', data: ids.map(id => ({ id, object: 'model' })) });

const shown = (trained: number, extra: Record<string, unknown> = {}) => ({
    model_info: { 'general.architecture': 'qwen2', 'qwen2.context_length': trained },
    ...extra,
});

/** Lists the one model `id`, with what `/api/show` says and what it is loaded with. */
async function contextWindowOf(id: string, show: unknown, loadedWith?: number) {
    const connection = await connect({
        'GET /v1/models': listing(id),
        'GET /api/ps': { models: loadedWith ? [{ name: id, model: id, context_length: loadedWith }] : [] },
        'POST /api/show': show,
    });
    const [model] = await listProviderModels(connection);
    return model.contextWindow;
}

describe('Ollama', () => {
    it('promises only the smallest default for a model that has no size set and is not loaded', async () => {
        await expect(contextWindowOf('qwen:14b', shown(32_768))).resolves.toBe(4096);
    });

    it('does not promise more than the model was trained for', async () => {
        await expect(contextWindowOf('tiny:1b', shown(2048))).resolves.toBe(2048);
    });

    it('reports what a loaded model has', async () => {
        await expect(contextWindowOf('qwen:14b', shown(131_072), 32_768)).resolves.toBe(32_768);
    });

    it('prefers the size set in the Modelfile, which Ollama reloads to', async () => {
        const show = shown(131_072, { parameters: 'stop       "<|end|>"\nnum_ctx                        8192' });

        await expect(contextWindowOf('qwen:8k', show)).resolves.toBe(8192);
        await runner.close();
        await expect(contextWindowOf('qwen:8k', show, 32_768)).resolves.toBe(8192);
    });

    it('reports all a cloud model was trained for', async () => {
        const show = shown(262_144, { remote_model: 'gpt-oss:120b' });

        await expect(contextWindowOf('gpt-oss:120b-cloud', show)).resolves.toBe(262_144);
    });

    it('asks its own API at the root, naming each model', async () => {
        const connection = await connect({
            'GET /v1/models': listing('a', 'b'),
            'GET /api/ps': { models: [] },
            'POST /api/show': shown(32_768),
        });

        await listProviderModels({ ...connection, apiKey: 'proxy-key' });

        expect(runner.requests.map(request => `${request.method} ${request.path}`).sort()).toEqual([
            'GET /api/ps',
            'GET /v1/models',
            'POST /api/show',
            'POST /api/show',
        ]);
        expect(
            runner.requests
                .filter(r => r.body)
                .map(r => r.body?.model)
                .sort()
        ).toEqual(['a', 'b']);
        expect(runner.requests.every(r => r.headers.authorization === 'Bearer proxy-key')).toBe(true);
    });

    it('still lists the models when its own API does not answer', async () => {
        const connection = await connect({ 'GET /v1/models': listing('a'), 'GET /api/ps': [500, {}] });

        await expect(listProviderModels(connection)).resolves.toEqual([{ id: 'a' }]);
    });

    it('asks for a schema, shown to the model as well, and reads the reply', async () => {
        const connection = await connect({ 'POST /v1/chat/completions': chatReply('{"title":"Cells"}') });
        const capabilities = defaultCapabilities(connection, 'qwen:14b');

        const result = await generateStructured({
            model: await createLanguageModel(connection, 'qwen:14b'),
            capabilities,
            spec: { name: 'note', root: 'object', schema: z.object({ title: z.string() }) },
            prompt: 'Name this note.',
        });

        expect(capabilities).toEqual({ structured: 'schema' });
        expect(result.data).toEqual({ title: 'Cells' });
        const sent = runner.requests[0].body;
        expect(sent?.response_format).toMatchObject({
            type: 'json_schema',
            json_schema: { schema: { properties: { title: { type: 'string' } } } },
        });
        expect(JSON.stringify(sent?.messages)).toContain('JSON Schema');
    });

    it('asks a cloud model with the prompt alone, since the cloud enforces no schema', async () => {
        const connection = await connect({});

        expect(defaultCapabilities(connection, 'gpt-oss:120b-cloud')).toEqual({ structured: 'prompt' });
        expect(defaultCapabilities(connection, 'kimi-k2:cloud')).toEqual({ structured: 'prompt' });
    });

    it('lets the address typed without /v1 be retried, by answering the 404 it got', async () => {
        const connection = await connect({ 'GET /v1/models': listing('a') });

        await expect(listProviderModels({ ...connection, baseUrl: runner.url })).rejects.toMatchObject({
            providerStatus: 404,
        });
    });
});
