import { ProviderError } from './errors';
import { secretOf } from './languageModel';
import { providerFor, type FetchJson } from './providers';
import type { ProviderConnection, ProviderModel } from './types';

type FetchLike = (
    url: string,
    init: { headers: Record<string, string>; redirect: 'error'; method?: string; body?: string }
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const createFetchJson =
    (fetchImpl: FetchLike): FetchJson =>
    async (url, { headers = {}, method, body } = {}) => {
        let response: Awaited<ReturnType<FetchLike>>;
        try {
            response = await fetchImpl(url, {
                headers,
                redirect: 'error',
                ...(method ? { method } : {}),
                ...(body === undefined ? {} : { body }),
            });
        } catch {
            throw new ProviderError(`Could not reach the provider at ${new URL(url).origin}`, 502);
        }
        if (!response.ok) {
            throw new ProviderError(
                `The provider refused the model list request (HTTP ${response.status})`,
                response.status
            );
        }
        return response.json();
    };

/**
 * Asks a Provider which models it offers, as its definition knows how. Used when a connection is added or tested, so a
 * mistyped key or address shows at once. The key is sent only to that Provider and never put in an error.
 */
export async function listProviderModels(
    connection: ProviderConnection,
    fetchImpl: FetchLike = fetch as unknown as FetchLike
): Promise<ProviderModel[]> {
    const provider = providerFor(connection.kind);
    const apiKey = await secretOf(connection);
    return provider.listModels(
        { connectionId: connection.id, baseUrl: connection.baseUrl, apiKey },
        createFetchJson(fetchImpl)
    );
}
