import { BadRequest, ServiceUnavailable } from '@/core/error';
import { withStreamErrorCode } from './errors';
import { createLanguageModel, defaultCapabilities } from './languageModel';
import { listProviderModels } from './providerModels';
import type { ConnectionWithModels, ModelSelection, ProviderConnection, ProviderResolver, ResolvedModel } from './types';

/**
 * A resolver with no connections: it lists nothing and refuses to resolve. It is what the Local Service runs on until
 * `installProviderResolver` sets the real one (the Learner's stored Provider Connections), so an AI feature that runs
 * before any Provider is set up says so plainly instead of reaching for a key from somewhere else.
 */
export function createEmptyProviderResolver(): ProviderResolver {
    return {
        async listModels(): Promise<ConnectionWithModels[]> {
            return [];
        },

        async resolve(): Promise<ResolvedModel> {
            throw withStreamErrorCode(new ServiceUnavailable('No AI provider is set up yet'), 'no_provider');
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
                throw withStreamErrorCode(new BadRequest(`Unknown connection "${selection.connectionId}"`), 'no_provider');
            }
            const chosen = selection?.modelId ?? modelId;
            return {
                model: await createLanguageModel(connection, chosen),
                capabilities: defaultCapabilities(connection, chosen),
                selection: { connectionId: connection.id, modelId: chosen },
            };
        },
    };
}
