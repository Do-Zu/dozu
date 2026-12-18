import { BadRequest, Conflict, ServiceUnavailable } from '@/core/error';
import type { ProviderConnectionRepo, ProviderConnectionRow } from '@/repositories/ai/providerConnection.repo';
import { withStreamErrorCode } from './errors';
import { createLanguageModel, defaultCapabilities } from './languageModel';
import { listProviderModels } from './providerModels';
import { SecretStoreError, type SecretStore } from './secretStore';
import type { ConnectionWithModels, ModelSelection, ProviderConnection, ProviderResolver, ResolvedModel } from './types';

/** A resolver over the Learner's stored connections, which also hands out one connection for work that is not chat. */
export interface StoredProviderResolver extends ProviderResolver {
    /** One connection with its key read lazily, e.g. for embeddings. Rejects with a 400 for an unknown id. */
    getConnection(id: string): Promise<ProviderConnection>;
}

export interface StoredProviderResolverDeps {
    repo: ProviderConnectionRepo;
    secrets: SecretStore;
    /** Replaceable so a test needs no network. */
    listModelsOf?: typeof listProviderModels;
}

/** What the Learner can do about a secret that could not be read. The message never holds the secret. */
function secretFailure(error: unknown, label: string): unknown {
    if (!(error instanceof SecretStoreError)) return error;
    if (error.code === 'unavailable') {
        return new ServiceUnavailable(`The key for ${label} cannot be read right now: ${error.message}`);
    }
    if (error.code === 'signin_expired') {
        return withStreamErrorCode(
            new Conflict(`Sign in to ${label} again: remove it in Settings and add it once more`),
            'signin_required'
        );
    }
    return withStreamErrorCode(new Conflict(`Reconnect ${label}: its key can no longer be read`), 'signin_required');
}

function toConnection(row: ProviderConnectionRow, secrets: SecretStore): ProviderConnection {
    return {
        id: row.id,
        kind: row.kind,
        baseUrl: row.baseUrl ?? undefined,
        apiKey:
            row.authType !== 'none'
                ? () =>
                      secrets
                          .get(row.id)
                          .then(secret => secret.value)
                          .catch(error => {
                              throw secretFailure(error, row.label);
                          })
                : undefined,
    };
}

const messageOf = (error: unknown): string =>
    error instanceof Error && error.message ? error.message : 'The models could not be listed';

/**
 * Resolves models from the stored Provider Connections (#79). Rows are read on every call and model lists are never
 * cached, so a connection the Learner just added, changed or removed applies at once. The key is read from the
 * secret store only when a request is actually built, and it appears in no error and no returned object.
 */
export function createStoredProviderResolver({
    repo,
    secrets,
    listModelsOf = listProviderModels,
}: StoredProviderResolverDeps): StoredProviderResolver {
    return {
        async getConnection(id: string): Promise<ProviderConnection> {
            const row = await repo.getById(id);
            if (!row) throw new BadRequest(`Unknown connection "${id}"`);
            return toConnection(row, secrets);
        },

        async listModels(): Promise<ConnectionWithModels[]> {
            const rows = await repo.list();
            return Promise.all(
                rows.map(async (row): Promise<ConnectionWithModels> => {
                    const base = { connectionId: row.id, label: row.label, kind: row.kind };
                    return listModelsOf(toConnection(row, secrets)).then(
                        models => ({ ...base, models }),
                        (error: unknown) => ({ ...base, models: [], error: messageOf(error) })
                    );
                })
            );
        },

        async resolve(selection?: ModelSelection): Promise<ResolvedModel> {
            const rows = await repo.list();
            if (rows.length === 0) throw withStreamErrorCode(new ServiceUnavailable('No AI provider is set up yet'), 'no_provider');

            let row: ProviderConnectionRow | undefined;
            let modelId: string | null;
            if (selection) {
                row = rows.find(candidate => candidate.id === selection.connectionId);
                if (!row) {
                    throw withStreamErrorCode(new BadRequest(`Unknown connection "${selection.connectionId}"`), 'no_provider');
                }
                modelId = selection.modelId;
            } else {
                row = rows.find(candidate => candidate.isDefault);
                if (!row) throw withStreamErrorCode(new Conflict('Choose a default AI provider in Settings'), 'no_provider');
                modelId = row.selectedModel;
                if (!modelId) throw withStreamErrorCode(new Conflict(`Choose a model for ${row.label} in Settings`), 'no_provider');
            }

            const connection = toConnection(row, secrets);
            return {
                model: await createLanguageModel(connection, modelId),
                capabilities: defaultCapabilities(connection, modelId),
                selection: { connectionId: row.id, modelId },
            };
        },
    };
}
