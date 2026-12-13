import type { ProviderPreset } from './types';

export const lmStudio: ProviderPreset = {
    id: 'lm-studio',
    kind: 'lm-studio',
    displayName: 'LM Studio',
    defaultBaseUrl: 'http://localhost:1234/v1',
    authMode: 'local',
    docsHintKey: 'presets.lmStudio.hint',
};
