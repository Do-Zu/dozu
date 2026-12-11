import type { ProviderKind } from '@/types/ai/providerConnection';

/** How the Learner connects: pasting an API key for a hosted Provider, or giving the address of a local runner. */
export type ProviderAuthMode = 'api-key' | 'local';

export type ProviderPresetId =
    | 'openai'
    | 'anthropic'
    | 'google'
    | 'openrouter'
    | 'ollama'
    | 'lm-studio'
    | 'llama-cpp'
    | 'openai-compatible';

export interface ProviderPreset {
    id: ProviderPresetId;
    /** The kind the Local Service knows this Provider by. Every local runner is 'openai-compatible'. */
    kind: ProviderKind;
    /** Brand name: shown as is, not translated. */
    displayName: string;
    /** Pre-filled address for local runners. Hosted Providers have a fixed address, so it is null. */
    defaultBaseUrl: string | null;
    authMode: ProviderAuthMode;
    /** Key inside the `providers` i18n namespace with a one-line hint about where to get the key or address. */
    docsHintKey: string;
    /** Google's free tier lets human reviewers read prompts: the form shows a warning. */
    showsFreeTierWarning: boolean;
}

export const PROVIDER_PRESETS: readonly ProviderPreset[] = Object.freeze([
    {
        id: 'openai',
        kind: 'openai',
        displayName: 'OpenAI',
        defaultBaseUrl: null,
        authMode: 'api-key',
        docsHintKey: 'presets.openai.hint',
        showsFreeTierWarning: false,
    },
    {
        id: 'anthropic',
        kind: 'anthropic',
        displayName: 'Anthropic',
        defaultBaseUrl: null,
        authMode: 'api-key',
        docsHintKey: 'presets.anthropic.hint',
        showsFreeTierWarning: false,
    },
    {
        id: 'google',
        kind: 'google',
        displayName: 'Google Gemini',
        defaultBaseUrl: null,
        authMode: 'api-key',
        docsHintKey: 'presets.google.hint',
        showsFreeTierWarning: true,
    },
    {
        id: 'openrouter',
        kind: 'openrouter',
        displayName: 'OpenRouter',
        defaultBaseUrl: null,
        authMode: 'api-key',
        docsHintKey: 'presets.openrouter.hint',
        showsFreeTierWarning: false,
    },
    {
        id: 'ollama',
        kind: 'openai-compatible',
        displayName: 'Ollama',
        defaultBaseUrl: 'http://localhost:11434/v1',
        authMode: 'local',
        docsHintKey: 'presets.ollama.hint',
        showsFreeTierWarning: false,
    },
    {
        id: 'lm-studio',
        kind: 'openai-compatible',
        displayName: 'LM Studio',
        defaultBaseUrl: 'http://localhost:1234/v1',
        authMode: 'local',
        docsHintKey: 'presets.lmStudio.hint',
        showsFreeTierWarning: false,
    },
    {
        id: 'llama-cpp',
        kind: 'openai-compatible',
        displayName: 'llama.cpp',
        defaultBaseUrl: 'http://127.0.0.1:9931/v1',
        authMode: 'local',
        docsHintKey: 'presets.llamaCpp.hint',
        showsFreeTierWarning: false,
    },
    {
        id: 'openai-compatible',
        kind: 'openai-compatible',
        displayName: 'Other OpenAI-compatible',
        defaultBaseUrl: null,
        authMode: 'local',
        docsHintKey: 'presets.openaiCompatible.hint',
        showsFreeTierWarning: false,
    },
]);

export const API_KEY_PRESETS: readonly ProviderPreset[] = PROVIDER_PRESETS.filter(
    (preset) => preset.authMode === 'api-key',
);

export const LOCAL_PRESETS: readonly ProviderPreset[] = PROVIDER_PRESETS.filter(
    (preset) => preset.authMode === 'local',
);

/** Brand name of a saved connection's kind. A local runner is 'openai-compatible'; its own label tells them apart. */
export const getKindDisplayName = (kind: ProviderKind): string =>
    PROVIDER_PRESETS.find((preset) => preset.id === kind)?.displayName ?? kind;
