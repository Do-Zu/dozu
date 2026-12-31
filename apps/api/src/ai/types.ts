import type { LanguageModel } from 'ai';

/**
 * The `kind` of a Provider, as its definition in ./providers names it (ADR 0003). A string rather than a union, so
 * adding a Provider edits no shared type; `providerFor` refuses a kind nothing defines.
 */
export type ProviderKind = string;

/** How a connection proves who the Learner is: a key they typed, nothing (a local runner), or a sign-in. */
export type ProviderAuthType = 'api-key' | 'none' | 'oauth';

/**
 * How a structured reply is asked for and read back:
 * - `schema`: the Provider enforces a JSON Schema (OpenAI, Anthropic, Gemini, OpenRouter).
 * - `json`: the Provider only promises "some JSON" (`response_format: json_object`).
 * - `prompt`: nothing is sent but the prompt, which carries the schema; the reply is parsed and validated here.
 *   This is the one that works on any local model.
 */
export type StructuredStrategy = 'schema' | 'json' | 'prompt';

/** One link between Dozu and a Provider. The secret is resolved lazily so refreshed sign-in tokens drop in. */
export interface ProviderConnection {
    id: string;
    kind: ProviderKind;
    /** Required for `openai-compatible`; optional for the others (a proxy or a regional endpoint). */
    baseUrl?: string;
    apiKey?: string | (() => string | Promise<string>);
    structured?: StructuredStrategy;
}

/** The Learner's choice of model: one model of one connection. */
export interface ModelSelection {
    connectionId: string;
    modelId: string;
}

export interface ModelCapabilities {
    structured: StructuredStrategy;
    /**
     * Ceiling for one reply. Asking a model for more than it can give makes the Provider reject the request.
     * Unknown for a runner we only know by address (any model can sit behind it): then no cap is set.
     */
    maxOutputTokens?: number;
    /**
     * The Provider reads `providerOptions.openai.reasoningEffort` (OpenAI and a ChatGPT plan, both on the Responses API, which
     * leaves it out for a model that does not reason). Any other Provider may refuse an option it does not know, so a request
     * for a low effort is sent only where this is true.
     */
    reasoningEffort?: boolean;
}

export interface ResolvedModel {
    model: LanguageModel;
    capabilities: ModelCapabilities;
    selection: ModelSelection;
}

export interface ProviderModel {
    id: string;
    label?: string;
    /** Tokens of prompt and reply the model can take, when the Provider says. */
    contextWindow?: number;
}

/**
 * A connection and the models the Learner can choose from on it. Never carries the secret.
 * When the Provider could not be asked (wrong key, runner not started), `models` is empty and `error` says why, so one
 * broken connection never hides the others.
 */
export interface ConnectionWithModels {
    connectionId: string;
    label: string;
    kind: ProviderKind;
    models: ProviderModel[];
    error?: string;
}

/** Where the Learner's connections come from: the stored ones (#79), whose secrets live in the Desktop App. */
export interface ProviderResolver {
    /** The model to use: the Learner's selection, or their default when none is given. */
    resolve(selection?: ModelSelection): Promise<ResolvedModel>;
    /** Every connection with its models, for the screen where the Learner chooses. Empty when none is set up. */
    listModels(): Promise<ConnectionWithModels[]>;
}
