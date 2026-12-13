import type { LanguageModel } from 'ai';
import { providerFor } from './providers';
import type { ModelCapabilities, ProviderConnection } from './types';

export function defaultCapabilities(connection: ProviderConnection, modelId?: string): ModelCapabilities {
    const capabilities = providerFor(connection.kind).capabilities(modelId);
    return { ...capabilities, structured: connection.structured ?? capabilities.structured };
}

export async function secretOf(connection: ProviderConnection): Promise<string | undefined> {
    const { apiKey } = connection;
    return typeof apiKey === 'function' ? await apiKey() : apiKey;
}

/**
 * Builds the AI SDK language model for one model of one connection, through its Provider's definition. Built per
 * request, so a key function is asked again each time and a refreshed token is used at once.
 */
export async function createLanguageModel(connection: ProviderConnection, modelId: string): Promise<LanguageModel> {
    const provider = providerFor(connection.kind);
    const apiKey = await secretOf(connection);
    return provider.createModel({ connectionId: connection.id, baseUrl: connection.baseUrl, apiKey }, modelId);
}
