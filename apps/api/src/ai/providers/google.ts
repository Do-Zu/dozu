import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { asList, isRecord, joinUrl, type ProviderDefinition } from './definition';

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

/** Gemini with a Google AI Studio API key. */
export const google: ProviderDefinition = {
    kind: 'google',
    auth: 'api-key',
    defaultBaseUrl: BASE_URL,
    createModel: ({ apiKey, baseUrl }, modelId) => createGoogleGenerativeAI({ apiKey, baseURL: baseUrl })(modelId),
    listModels: async ({ apiKey, baseUrl }, fetchJson) => {
        const headers: Record<string, string> = apiKey ? { 'x-goog-api-key': apiKey } : {};
        const body = await fetchJson(`${joinUrl(baseUrl ?? BASE_URL, '/models')}?pageSize=200`, { headers });
        if (!isRecord(body)) return [];
        return asList(body.models)
            .filter(isRecord)
            .filter(model => asList(model.supportedGenerationMethods).includes('generateContent'))
            .map(model => {
                const id = String(model.name).replace(/^models\//, '');
                return model.displayName ? { id, label: String(model.displayName) } : { id };
            });
    },
    capabilities: () => ({ structured: 'schema', maxOutputTokens: 32_000 }),
};
