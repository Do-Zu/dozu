import type { ProviderPreset } from './types';

export const openaiCompatible: ProviderPreset = {
    id: 'openai-compatible',
    kind: 'openai-compatible',
    displayName: 'Other OpenAI-compatible',
    defaultBaseUrl: null,
    authMode: 'local',
    docsHintKey: 'presets.openaiCompatible.hint',
};
