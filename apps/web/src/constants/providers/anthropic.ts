import type { ProviderPreset } from './types';

export const anthropic: ProviderPreset = {
    id: 'anthropic',
    kind: 'anthropic',
    displayName: 'Anthropic',
    defaultBaseUrl: null,
    authMode: 'api-key',
    docsHintKey: 'presets.anthropic.hint',
};
