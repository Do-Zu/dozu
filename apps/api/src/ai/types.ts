import type { LanguageModel } from 'ai';

/**
 * The ways Dozu can reach a Provider (ADR 0003). Ollama, LM Studio and llama.cpp are `openai-compatible`
 * connections with a local address. Sign-in kinds (ChatGPT, GitHub Copilot) are added by #80 and #81.
 */
export type ProviderKind = 'openai' | 'anthropic' | 'google' | 'openrouter' | 'openai-compatible';

/** How a connection proves who the Learner is: a key they typed, nothing (a local runner), or a sign-in (#80, #81). */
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
}

export interface ResolvedModel {
    model: LanguageModel;
    capabilities: ModelCapabilities;
    selection: ModelSelection;
}

export interface ProviderModel {
    id: string;
    label?: string;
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
