import type { ProviderPreset } from './types';

export const openai: ProviderPreset = {
    id: 'openai',
    kind: 'openai',
    displayName: 'OpenAI',
    defaultBaseUrl: null,
    authMode: 'api-key',
    docsHintKey: 'presets.openai.hint',
};
