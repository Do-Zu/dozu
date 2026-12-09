import type { LanguageModel } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { BadRequest } from '@/core/error';
import type { ModelCapabilities, ProviderConnection, ProviderKind } from './types';

const MAX_OUTPUT_TOKENS: Record<ProviderKind, number | undefined> = {
    openai: 16_000,
    anthropic: 16_000,
    google: 32_000,
    openrouter: 16_000,
    'openai-compatible': undefined,
};

export function defaultCapabilities(connection: ProviderConnection): ModelCapabilities {
    const hosted = connection.kind !== 'openai-compatible';
    return {
        structured: connection.structured ?? (hosted ? 'schema' : 'prompt'),
        maxOutputTokens: MAX_OUTPUT_TOKENS[connection.kind],
    };
}

async function secretOf(connection: ProviderConnection): Promise<string | undefined> {
    const { apiKey } = connection;
    return typeof apiKey === 'function' ? await apiKey() : apiKey;
}

/**
 * Builds the AI SDK language model for one model of one connection. Built per request, so a key function
 * is asked again each time and a refreshed token is used at once. The one switch on `kind` in the codebase.
 */
export async function createLanguageModel(connection: ProviderConnection, modelId: string): Promise<LanguageModel> {
    const apiKey = await secretOf(connection);
    const baseURL = connection.baseUrl;

    switch (connection.kind) {
        case 'openai':
            return createOpenAI({ apiKey, baseURL })(modelId);
        case 'anthropic':
            return createAnthropic({ apiKey, baseURL })(modelId);
        case 'google':
            return createGoogleGenerativeAI({ apiKey, baseURL })(modelId);
        case 'openrouter':
            return createOpenRouter({ apiKey, baseURL })(modelId);
        case 'openai-compatible':
            if (!baseURL) throw new BadRequest(`Connection "${connection.id}" needs an address (base URL)`);
            return createOpenAICompatible({ name: connection.id, baseURL, apiKey })(modelId);
    }
}
