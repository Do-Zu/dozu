import { createOpenAI } from '@ai-sdk/openai';
import { bearer, dataModels, joinUrl, type ProviderDefinition } from './definition';

const BASE_URL = 'https://api.openai.com/v1';

/** OpenAI with a pay-per-use API key. A ChatGPT plan is `./chatgpt`. */
export const openai: ProviderDefinition = {
    kind: 'openai',
    auth: 'api-key',
    defaultBaseUrl: BASE_URL,
    createModel: ({ apiKey, baseUrl }, modelId) => createOpenAI({ apiKey, baseURL: baseUrl })(modelId),
    listModels: async ({ apiKey, baseUrl }, fetchJson) =>
        dataModels(await fetchJson(joinUrl(baseUrl ?? BASE_URL, '/models'), { headers: bearer(apiKey) })),
    capabilities: () => ({ structured: 'schema', maxOutputTokens: 16_000 }),
};
