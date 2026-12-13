import type { ProviderPreset } from './types';

export const ollama: ProviderPreset = {
    id: 'ollama',
    kind: 'ollama',
    displayName: 'Ollama',
    defaultBaseUrl: 'http://localhost:11434/v1',
    authMode: 'local',
    docsHintKey: 'presets.ollama.hint',
};
