import type { ProviderPreset } from './types';

export const copilot: ProviderPreset = {
    id: 'copilot',
    kind: 'copilot',
    displayName: 'GitHub Copilot',
    defaultBaseUrl: null,
    authMode: 'sign-in',
    docsHintKey: 'presets.copilot.hint',
    warningKey: 'presets.copilot.warning',
    manageUsageUrl: 'https://github.com/settings/copilot',
};
