import { createAnthropic } from '@ai-sdk/anthropic';
import { dataModels, joinUrl, type ProviderDefinition } from './definition';

const BASE_URL = 'https://api.anthropic.com/v1';

/** Claude with an Anthropic API key. A Claude.ai sign-in may not be used by other apps (ADR 0003). */
export const anthropic: ProviderDefinition = {
    kind: 'anthropic',
    auth: 'api-key',
    defaultBaseUrl: BASE_URL,
    createModel: ({ apiKey, baseUrl }, modelId) => createAnthropic({ apiKey, baseURL: baseUrl })(modelId),
    listModels: async ({ apiKey, baseUrl }, fetchJson) => {
        const headers: Record<string, string> = apiKey
            ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }
            : {};
        return dataModels(await fetchJson(joinUrl(baseUrl ?? BASE_URL, '/models'), { headers }), 'display_name');
    },
    capabilities: () => ({ structured: 'schema', maxOutputTokens: 16_000 }),
};
