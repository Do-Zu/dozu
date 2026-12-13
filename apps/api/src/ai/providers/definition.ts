import type { LanguageModel } from 'ai';
import type { ModelCapabilities, ProviderModel } from '../types';

/**
 * What one Provider is, as far as the Local Service cares. Each Provider is one file in this folder that exports one of
 * these, plus one line in `./index.ts`. Shared code asks the definition and never branches on a kind, so adding or
 * changing a Provider touches no other Provider. See ./README.md.
 */
export interface ProviderDefinition {
    /** Stored on the connection row (32 characters at most) and sent by the web. Never rename a released kind. */
    kind: string;
    /**
     * - `api-key`: the Learner must enter a key.
     * - `optional-key`: a runner may want one.
     * - `oauth`: the Learner signs in. The Desktop App holds the tokens and hands out a fresh access token as `apiKey`
     *   (ADR 0010). The address is fixed: a token is never sent to an address the Learner typed.
     */
    auth: 'api-key' | 'optional-key' | 'oauth';
    /** The address used when the connection has none. */
    defaultBaseUrl?: string;
    /** The Learner must type the address (a local runner or their own server). */
    requiresAddress?: boolean;
    /** Appended and retried when an address typed without a path answers 404 (`http://localhost:11434`). */
    fallbackPath?: string;
    /** Built per request, so a refreshed token is used at once. Anything the Provider cannot accept is handled here. */
    createModel(input: ModelInput, modelId: string): LanguageModel | Promise<LanguageModel>;
    /** Every model the Learner can choose on this connection. Also the connection test. */
    listModels(input: ModelInput, fetchJson: FetchJson): Promise<ProviderModel[]>;
    capabilities(modelId?: string): ModelCapabilities;
}

/** A connection with its secret already read. */
export interface ModelInput {
    connectionId: string;
    baseUrl?: string;
    apiKey?: string;
}

/**
 * One request to a Provider's HTTP API, with the shared failure handling: unreachable and refused become a
 * ProviderError that never holds the key, and redirects fail so a key cannot follow one to another host.
 */
export type FetchJson = (
    url: string,
    init?: { headers?: Record<string, string>; method?: 'GET' | 'POST'; body?: string }
) => Promise<unknown>;

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
export const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

export const bearer = (apiKey: string | undefined): Record<string, string> =>
    apiKey ? { Authorization: `Bearer ${apiKey}` } : {};

/** `${base}/path`, whether or not the base ends in a slash. */
export const joinUrl = (base: string, path: string): string => `${base.replace(/\/+$/, '')}${path}`;

/** The `{ data: [{ id }] }` list that OpenAI, OpenRouter, Anthropic and the local runners answer with. */
export function dataModels(body: unknown, labelField?: string): ProviderModel[] {
    if (!isRecord(body)) return [];
    return asList(body.data)
        .filter(isRecord)
        .filter(model => typeof model.id === 'string')
        .map(model => {
            const id = String(model.id);
            const label = labelField ? model[labelField] : undefined;
            return label ? { id, label: String(label) } : { id };
        });
}
