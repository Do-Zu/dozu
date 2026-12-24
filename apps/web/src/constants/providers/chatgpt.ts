import type { ProviderPreset } from './types';

export const chatgpt: ProviderPreset = {
    id: 'chatgpt',
    kind: 'chatgpt',
    displayName: 'ChatGPT',
    defaultBaseUrl: null,
    authMode: 'sign-in',
    docsHintKey: 'presets.chatgpt.hint',
    // OpenAI asks an app that uses a ChatGPT plan to link the usage page.
    manageUsageUrl: 'https://chatgpt.com/settings/usage',
};
