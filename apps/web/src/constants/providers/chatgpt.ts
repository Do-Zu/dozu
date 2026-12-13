import type { ProviderPreset } from './types';

export const chatgpt: ProviderPreset = {
    id: 'chatgpt',
    kind: 'chatgpt',
    displayName: 'ChatGPT',
    defaultBaseUrl: null,
    authMode: 'sign-in',
    docsHintKey: 'presets.chatgpt.hint',
};
