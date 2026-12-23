import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { getPresetGroups } from '@/utils/ai/presetGroups';

import en from '../../../../../../../messages/en/providers.json';
import ProviderPresetList from '../ProviderPresetList';

vi.mock('next-intl', async (importOriginal) => {
    const { createTranslator } = await importOriginal<typeof import('next-intl')>();
    return {
        useTranslations: (namespace: 'providers') => createTranslator({ locale: 'en', messages: en, namespace }),
    };
});

const listOf = (signInKinds: string[], hasSecretStorage = true, selectedId = 'openai', isLocked = false) =>
    renderToStaticMarkup(
        createElement(ProviderPresetList, {
            groups: getPresetGroups(signInKinds, hasSecretStorage),
            selectedId,
            isLocked,
            onChoose: vi.fn(),
        }),
    );

/** The row of one Provider: its button, from the opening tag to its name. */
const rowOf = (view: string, name: string) =>
    view.match(/<button[^>]*>.*?<\/button>/g)?.find((row) => row.includes(`>${name}<`)) ?? '';

describe('the Provider list of the add dialog', () => {
    it('heads each group, with signing in only where the app offers it', () => {
        expect(listOf(['copilot'])).toContain('>Sign in with your account<');
        expect(listOf(['copilot'])).toContain('>GitHub Copilot<');
        expect(listOf([])).not.toContain('Sign in with your account');
        expect(listOf([])).not.toContain('GitHub Copilot');
        expect(listOf([])).toContain('>Use an API key<');
        expect(listOf([])).toContain('>Use a model on this computer<');
    });

    it('marks the chosen Provider as pressed, and only that one', () => {
        const view = listOf([], true, 'anthropic');

        expect(rowOf(view, 'Anthropic')).toContain('aria-pressed="true"');
        expect(view.match(/aria-pressed="true"/g)).toHaveLength(1);
    });

    it('gives each Provider its two letters', () => {
        expect(rowOf(listOf([]), 'LM Studio')).toContain('>LM<');
    });

    it('disables the API key rows without secret storage, not the local ones', () => {
        const view = listOf([], false, 'ollama');

        expect(rowOf(view, 'OpenAI')).toContain('disabled=""');
        expect(rowOf(view, 'OpenRouter')).toContain('disabled=""');
        expect(rowOf(view, 'Ollama')).not.toContain('disabled=""');
        expect(rowOf(view, 'Other OpenAI-compatible')).not.toContain('disabled=""');
    });

    it('holds every row still while a connection is being saved', () => {
        const view = listOf([], true, 'openai', true);

        expect(view.match(/disabled=""/g)).toHaveLength(8);
    });
});
