import { BadRequest, ServiceUnavailable } from '@/core/error';
import { getAvailableModels, getDefaultProviderWithApiKeyAndModels } from '@/repositories/generate/llm/llm.repo';
import { createLanguageModel, defaultCapabilities } from './languageModel';
import { listProviderModels } from './providerModels';
import type { ConnectionWithModels, ModelSelection, ProviderConnection, ProviderResolver, ResolvedModel } from './types';

/** The one provider, key and model that the old admin tables mark as default. */
export interface LegacyDefaultSetting {
    provider: { providerId: number; name: string; baseUrl: string | null };
    apiKey: { keyId: number; keyValue: string };
    model: { name: string };
}

/**
 * The seam for #79. Until Provider Connections are stored (OS-encrypted, chosen by the Learner), the only connection
 * is the database default the Website was already using. It is read on every call, never cached, so a changed
 * default applies at once. #79 replaces this with a resolver over stored connections; nothing that calls
 * `ProviderResolver` changes.
 */
export function createLegacyDbProviderResolver(
    readDefault: () => Promise<LegacyDefaultSetting> = getDefaultProviderWithApiKeyAndModels,
    readModels: (providerId: number, apiKeyId: number) => Promise<Array<{ name: string }>> = getAvailableModels
): ProviderResolver {
    return {
        async listModels(): Promise<ConnectionWithModels[]> {
            let setting: LegacyDefaultSetting;
            try {
                setting = await readDefault();
            } catch {
                return [];
            }
            const models = await readModels(setting.provider.providerId, setting.apiKey.keyId);
            return [
                {
                    connectionId: String(setting.provider.providerId),
                    label: setting.provider.name,
                    kind: 'openai-compatible',
                    models: models.map(model => ({ id: model.name })),
                },
            ];
        },

        async resolve(selection?: ModelSelection): Promise<ResolvedModel> {
            let setting: LegacyDefaultSetting;
            try {
                setting = await readDefault();
            } catch {
                throw new ServiceUnavailable('No AI provider is set up yet');
            }

            const { provider, apiKey, model } = setting;
            const connectionId = String(provider.providerId);
            if (selection && selection.connectionId !== connectionId) {
                throw new BadRequest(`Unknown connection "${selection.connectionId}"`);
            }
            if (!provider.baseUrl) {
                throw new ServiceUnavailable(`The AI provider "${provider.name}" has no address (base URL)`);
            }

            const connection: ProviderConnection = {
                id: connectionId,
                kind: 'openai-compatible',
                baseUrl: provider.baseUrl,
                apiKey: apiKey.keyValue,
                structured: 'json',
            };
            const modelId = selection?.modelId ?? model.name;

            return {
                model: await createLanguageModel(connection, modelId),
                capabilities: defaultCapabilities(connection),
                selection: { connectionId, modelId },
            };
        },
    };
}

/** One fixed connection and model. For tests, and for a developer pointing the Local Service at a runner by hand. */
export function createStaticProviderResolver(connection: ProviderConnection, modelId: string): ProviderResolver {
    return {
        async listModels(): Promise<ConnectionWithModels[]> {
            const models = await listProviderModels(connection);
            return [{ connectionId: connection.id, label: connection.id, kind: connection.kind, models }];
        },

        async resolve(selection?: ModelSelection): Promise<ResolvedModel> {
            if (selection && selection.connectionId !== connection.id) {
                throw new BadRequest(`Unknown connection "${selection.connectionId}"`);
            }
            const chosen = selection?.modelId ?? modelId;
            return {
                model: await createLanguageModel(connection, chosen),
                capabilities: defaultCapabilities(connection),
                selection: { connectionId: connection.id, modelId: chosen },
            };
        },
    };
}
