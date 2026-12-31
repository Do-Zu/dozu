import { createOpenAI } from '@ai-sdk/openai';
import { wrapLanguageModel, type LanguageModelMiddleware } from 'ai';
import { bearer, dataModels, joinUrl, type ProviderDefinition } from './definition';

const BASE_URL = 'https://api.openai.com/v1';

/**
 * OpenAI's strict mode takes only a subset of JSON Schema: no extra keys (our formats keep unknown ones, which
 * becomes `additionalProperties: {}`) and no optional fields. It answers 400 to the whole request. The schema is sent
 * as guidance instead; the reply is validated here either way, and sent back once when it does not fit.
 */
const lenientSchema: LanguageModelMiddleware = {
    specificationVersion: 'v3',
    transformParams: async ({ params }) => ({
        ...params,
        providerOptions: {
            ...params.providerOptions,
            openai: { strictJsonSchema: false, ...params.providerOptions?.openai },
        },
    }),
};

/** OpenAI with a pay-per-use API key. A ChatGPT plan is `./chatgpt`. */
export const openai: ProviderDefinition = {
    kind: 'openai',
    auth: 'api-key',
    defaultBaseUrl: BASE_URL,
    createModel: ({ apiKey, baseUrl }, modelId) =>
        wrapLanguageModel({ model: createOpenAI({ apiKey, baseURL: baseUrl })(modelId), middleware: lenientSchema }),
    listModels: async ({ apiKey, baseUrl }, fetchJson) =>
        dataModels(await fetchJson(joinUrl(baseUrl ?? BASE_URL, '/models'), { headers: bearer(apiKey) })),
    capabilities: () => ({ structured: 'schema', maxOutputTokens: 16_000, reasoningEffort: true }),
};
