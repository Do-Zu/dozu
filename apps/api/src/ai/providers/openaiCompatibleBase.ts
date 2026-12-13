import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { BadRequest } from '@/core/error';
import { bearer, dataModels, joinUrl, type ProviderDefinition } from './definition';

/**
 * What every server that speaks the OpenAI chat API shares. A local runner starts from this and overrides what it does
 * better (its own model list, context sizes, structured output).
 */
export function openAICompatible(
    kind: string,
    overrides: Partial<Omit<ProviderDefinition, 'kind'>> = {}
): ProviderDefinition {
    const addressOf = (connectionId: string, baseUrl: string | undefined): string => {
        if (!baseUrl) throw new BadRequest(`Connection "${connectionId}" needs an address (base URL)`);
        return baseUrl;
    };

    return {
        kind,
        auth: 'optional-key',
        requiresAddress: true,
        fallbackPath: '/v1',
        createModel: ({ connectionId, apiKey, baseUrl }, modelId) =>
            createOpenAICompatible({ name: connectionId, baseURL: addressOf(connectionId, baseUrl), apiKey })(modelId),
        listModels: async ({ connectionId, apiKey, baseUrl }, fetchJson) =>
            dataModels(
                await fetchJson(joinUrl(addressOf(connectionId, baseUrl), '/models'), { headers: bearer(apiKey) })
            ),
        // Any model can sit behind an address: ask with the prompt alone and set no reply cap.
        capabilities: () => ({ structured: 'prompt' }),
        ...overrides,
    };
}
