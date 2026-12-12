import type { ProviderPreset } from './types';

export const llamaCpp: ProviderPreset = {
    id: 'llama-cpp',
    kind: 'llama-cpp',
    displayName: 'llama.cpp',
    defaultBaseUrl: 'http://127.0.0.1:9931/v1',
    authMode: 'local',
    docsHintKey: 'presets.llamaCpp.hint',
};
