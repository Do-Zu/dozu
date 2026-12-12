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
    return { id: 'c', kind: 'lm-studio', baseUrl: `${runner.url}/v1` };
};

const listing = (...ids: string[]) => ({ object: 'list', data: ids.map(id => ({ id, object: 'model' })) });
const instance = (id: string, contextLength: number) => ({ id, config: { context_length: contextLength } });

describe('LM Studio', () => {
    it('reports the context of each loaded instance, and none for a model that is not loaded', async () => {
        const connection = await connect({
            'GET /v1/models': listing('llama', 'llama:2', 'qwen'),
            'GET /api/v1/models': {
                models: [
                    {
                        key: 'llama',
                        max_context_length: 131_072,
                        loaded_instances: [instance('llama', 8192), instance('llama:2', 6000)],
                    },
                    { key: 'qwen', max_context_length: 262_144, loaded_instances: [] },
                ],
            },
        });

        await expect(listProviderModels(connection)).resolves.toEqual([
            { id: 'llama', contextWindow: 8192 },
            { id: 'llama:2', contextWindow: 6000 },
            { id: 'qwen' },
        ]);
    });

    it('asks the older API when the server has no /api/v1, which it says with a 200', async () => {
        const connection = await connect({
            'GET /v1/models': listing('llama', 'qwen'),
            'GET /api/v1/models': { error: 'Unexpected endpoint or method. (GET /api/v1/models)' },
            'GET /api/v0/models': {
                data: [
                    { id: 'llama', state: 'loaded', loaded_context_length: 8192 },
                    { id: 'qwen', state: 'not-loaded', max_context_length: 262_144 },
                ],
            },
        });

        await expect(listProviderModels(connection)).resolves.toEqual([
            { id: 'llama', contextWindow: 8192 },
            { id: 'qwen' },
        ]);
    });

    it('still lists the models when neither of its own APIs answers', async () => {
        const connection = await connect({
            'GET /v1/models': listing('llama'),
            'GET /api/v1/models': [500, {}],
            'GET /api/v0/models': [500, {}],
        });

        await expect(listProviderModels(connection)).resolves.toEqual([{ id: 'llama' }]);
    });

    it('answers 404 for a path without a model list, so an address typed without /v1 is retried', async () => {
        const connection = await connect({
            'GET /models': { error: 'Unexpected endpoint or method. (GET /models)' },
        });

        await expect(listProviderModels({ ...connection, baseUrl: runner.url })).rejects.toMatchObject({
            providerStatus: 404,
        });
    });

    it('asks for a schema, shown to the model as well, and reads the reply', async () => {
        const connection = await connect({ 'POST /v1/chat/completions': chatReply('{"title":"Cells"}') });
        const capabilities = defaultCapabilities(connection, 'llama');

        const result = await generateStructured({
            model: await createLanguageModel(connection, 'llama'),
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
