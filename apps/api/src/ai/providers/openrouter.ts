import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { bearer, dataModels, joinUrl, type ProviderDefinition } from './definition';

const BASE_URL = 'https://openrouter.ai/api/v1';

export const openrouter: ProviderDefinition = {
    kind: 'openrouter',
    auth: 'api-key',
    defaultBaseUrl: BASE_URL,
    createModel: ({ apiKey, baseUrl }, modelId) => createOpenRouter({ apiKey, baseURL: baseUrl })(modelId),
    listModels: async ({ apiKey, baseUrl }, fetchJson) =>
        dataModels(await fetchJson(joinUrl(baseUrl ?? BASE_URL, '/models'), { headers: bearer(apiKey) })),
    capabilities: () => ({ structured: 'schema', maxOutputTokens: 16_000 }),
};
