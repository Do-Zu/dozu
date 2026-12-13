import type { ProviderPreset } from './types';

export const google: ProviderPreset = {
    id: 'google',
    kind: 'google',
    displayName: 'Google Gemini',
    defaultBaseUrl: null,
    authMode: 'api-key',
    docsHintKey: 'presets.google.hint',
    // Google's free tier lets human reviewers read prompts
    warningKey: 'presets.google.freeTierWarning',
};
