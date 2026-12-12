import { BadRequest } from '@/core/error';
import { ProviderError } from './errors';
import type { ProviderConnection, ProviderModel } from './types';

type FetchLike = (
    url: string,
    init: { headers: Record<string, string>; redirect: 'error' }
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const DEFAULT_URLS = {
    openai: 'https://api.openai.com/v1',
    openrouter: 'https://openrouter.ai/api/v1',
    anthropic: 'https://api.anthropic.com/v1',
    google: 'https://generativelanguage.googleapis.com/v1beta',
} as const;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function modelsUrl(connection: ProviderConnection): string {
    const base =
        connection.baseUrl ?? (connection.kind === 'openai-compatible' ? undefined : DEFAULT_URLS[connection.kind]);
    if (!base) throw new BadRequest(`Connection "${connection.id}" needs an address (base URL)`);
    const url = `${base.replace(/\/+$/, '')}/models`;
    return connection.kind === 'google' ? `${url}?pageSize=200` : url;
}

function headersFor(connection: ProviderConnection, apiKey: string | undefined): Record<string, string> {
    if (!apiKey) return {};
    if (connection.kind === 'anthropic') return { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' };
    if (connection.kind === 'google') return { 'x-goog-api-key': apiKey };
    return { Authorization: `Bearer ${apiKey}` };
}

function parseModels(kind: ProviderConnection['kind'], body: unknown): ProviderModel[] {
    if (!isRecord(body)) return [];
    if (kind === 'google') {
        return asList(body.models)
            .filter(isRecord)
            .filter(m => asList(m.supportedGenerationMethods).includes('generateContent'))
            .map(m => ({
                id: String(m.name).replace(/^models\//, ''),
                label: m.displayName ? String(m.displayName) : undefined,
            }))
            .map(({ id, label }) => (label ? { id, label } : { id }));
    }
    return asList(body.data)
        .filter(isRecord)
        .filter(m => typeof m.id === 'string')
        .map(m =>
            kind === 'anthropic' && m.display_name
                ? { id: String(m.id), label: String(m.display_name) }
                : { id: String(m.id) }
        );
}

/**
 * Asks a Provider which models it offers, through the model list its own API publishes (OpenAI, OpenRouter,
 * Anthropic, Gemini, and Ollama, LM Studio or llama.cpp at their local address). Used when a connection is added or
 * tested, so a mistyped key or address shows at once. The key is sent only to that Provider and never put in an error;
 * `redirect: 'error'` makes a redirect fail instead of carrying the key header to another host.
 */
export async function listProviderModels(
    connection: ProviderConnection,
    fetchImpl: FetchLike = fetch as unknown as FetchLike
): Promise<ProviderModel[]> {
    const url = modelsUrl(connection);
    const apiKey = typeof connection.apiKey === 'function' ? await connection.apiKey() : connection.apiKey;

    let response: Awaited<ReturnType<FetchLike>>;
    try {
        response = await fetchImpl(url, { headers: headersFor(connection, apiKey), redirect: 'error' });
    } catch {
        throw new ProviderError(`Could not reach the provider at ${new URL(url).origin}`, 502);
    }
    if (!response.ok) {
        throw new ProviderError(
            `The provider refused the model list request (HTTP ${response.status})`,
            response.status
        );
    }
    return parseModels(connection.kind, await response.json());
}
