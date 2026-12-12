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
    return { id: 'c', kind: 'llama-cpp', baseUrl: `${runner.url}/v1` };
};

const props = { default_generation_settings: { n_ctx: 4096 } };

describe('llama.cpp', () => {
    it('reports the context of one slot from the model list, with no second request', async () => {
        const connection = await connect({
            'GET /v1/models': { data: [{ id: 'qwen.gguf', meta: { n_ctx: 8192, n_ctx_train: 32_768 } }] },
        });

        await expect(listProviderModels(connection)).resolves.toEqual([{ id: 'qwen.gguf', contextWindow: 8192 }]);
        expect(runner.requests).toHaveLength(1);
    });

    it('asks /props at the root when the server does not list the size', async () => {
        const connection = await connect({
            'GET /v1/models': { data: [{ id: 'qwen.gguf', meta: { n_ctx_train: 32_768 } }] },
            'GET /props': props,
        });

        await expect(listProviderModels(connection)).resolves.toEqual([{ id: 'qwen.gguf', contextWindow: 4096 }]);
    });

    it('gives a router only the sizes of the models it has loaded', async () => {
        const connection = await connect({
            'GET /v1/models': {
                data: [
                    { id: 'loaded', status: { value: 'loaded' }, meta: { n_ctx: 16_384 } },
                    { id: 'waiting', status: { value: 'unloaded' }, context_length: 131_072 },
                ],
            },
            'GET /props': props,
        });

        await expect(listProviderModels(connection)).resolves.toEqual([
            { id: 'loaded', contextWindow: 16_384 },
            { id: 'waiting' },
        ]);
        expect(runner.requests).toHaveLength(1);
    });

    it('still lists the model when /props does not answer', async () => {
        const connection = await connect({ 'GET /v1/models': { data: [{ id: 'qwen.gguf', meta: null }] } });

        await expect(listProviderModels(connection)).resolves.toEqual([{ id: 'qwen.gguf' }]);
    });

    it('asks for a schema, shown to the model as well, and reads the reply', async () => {
        const connection = await connect({ 'POST /v1/chat/completions': chatReply('{"title":"Cells"}') });
        const capabilities = defaultCapabilities(connection, 'qwen.gguf');

        const result = await generateStructured({
            model: await createLanguageModel(connection, 'qwen.gguf'),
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
});
