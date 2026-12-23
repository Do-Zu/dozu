import { describe, expect, it } from 'vitest';

import { getProviderMonogram } from '../providerView';

describe('the Provider monogram', () => {
    it.each([
        ['copilot', 'Co'],
        ['openai', 'Op'],
        ['anthropic', 'An'],
        ['google', 'Gg'],
        ['openrouter', 'Or'],
        ['ollama', 'Ol'],
        ['lm-studio', 'LM'],
        ['llama-cpp', 'll'],
        ['openai-compatible', 'Ot'],
        ['chatgpt', 'Ch'],
    ])('for %s is %s', (kind, monogram) => {
        expect(getProviderMonogram(kind)).toBe(monogram);
    });

    it('is the first two letters for a kind the app does not know', () => {
        expect(getProviderMonogram('mistral')).toBe('Mi');
    });
});
