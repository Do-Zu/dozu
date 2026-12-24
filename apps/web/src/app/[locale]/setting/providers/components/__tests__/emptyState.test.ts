import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import en from '../../../../../../../messages/en/providers.json';
import EmptyProvidersState from '../EmptyProvidersState';

const signIn = vi.hoisted(() => ({ kinds: [] as string[] }));

vi.mock('@/hooks/ai/useSignInKinds', () => ({ useSignInKinds: () => signIn.kinds }));

vi.mock('next-intl', async (importOriginal) => {
    const { createTranslator } = await importOriginal<typeof import('next-intl')>();
    return {
        useTranslations: (namespace: 'providers') => createTranslator({ locale: 'en', messages: en, namespace }),
    };
});

const emptyState = (signInKinds: string[], isApiKeyDisabled = false) => {
    signIn.kinds = signInKinds;
    return renderToStaticMarkup(createElement(EmptyProvidersState, { onChoosePreset: vi.fn(), isApiKeyDisabled }));
};

const disabledNames = (view: string) =>
    (view.match(/<button[^>]*disabled=""[^>]*>[^<]*</g) ?? []).map((button) =>
        button.slice(button.indexOf('>') + 1, -1),
    );

describe('the empty state', () => {
    it('invites the Learner to connect a Provider', () => {
        const view = emptyState([]);

        expect(view).toMatch(/<h3[^>]*>Connect an AI provider</);
        expect(view).toContain('Dozu uses the AI provider you choose. Pick one to get started.');
    });

    it('offers each Provider under how it connects, signing in only where the app can', () => {
        expect(emptyState([])).not.toContain('Sign in with your account');
        expect(emptyState([])).toContain('>Use an API key<');
        expect(emptyState([])).toContain('>Use a model on this computer<');
        expect(emptyState(['copilot'])).toContain('>Sign in with your account<');
        expect(emptyState(['copilot'])).toContain('>GitHub Copilot<');
    });

    it('disables only the API key Providers without secret storage', () => {
        expect(disabledNames(emptyState([], true))).toEqual(['OpenAI', 'Anthropic', 'Google Gemini', 'OpenRouter']);
    });

    it('disables signing in too, which also has a secret to store', () => {
        expect(disabledNames(emptyState(['copilot'], true))).toContain('GitHub Copilot');
    });

    it('disables nothing where secrets can be stored', () => {
        expect(disabledNames(emptyState(['copilot']))).toEqual([]);
    });
});
