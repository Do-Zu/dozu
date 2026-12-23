import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { Sheet } from '@/components/ui/sheet';
import type { ConnectionView } from '@/types/ai/providerConnection';

import en from '../../../../../../../messages/en/providers.json';
import { ManageProviderPanelContent } from '../ManageProviderPanel';

vi.mock('next-intl', async (importOriginal) => {
    const { createTranslator } = await importOriginal<typeof import('next-intl')>();
    return {
        useTranslations: (namespace: 'providers') => createTranslator({ locale: 'en', messages: en, namespace }),
    };
});

const connection = (changes: Partial<ConnectionView>): ConnectionView => ({
    id: 'c1',
    kind: 'openai',
    label: 'Work key',
    baseUrl: null,
    authType: 'api-key',
    keyHint: '…a1b2',
    status: 'ok',
    isDefault: false,
    selectedModel: 'gpt-5',
    ...changes,
});

const openAi = connection({});
const ollama = connection({ kind: 'ollama', label: 'Ollama', authType: 'none', keyHint: null });
const copilot = connection({ kind: 'copilot', label: 'My Copilot', authType: 'oauth', keyHint: null });

const panelOf = (shown: ConnectionView) =>
    renderToStaticMarkup(
        createElement(
            Sheet,
            { open: true },
            createElement(ManageProviderPanelContent, {
                connection: shown,
                modelsState: { models: [{ id: 'gpt-5' }] },
                onSelectModel: vi.fn(),
                onTest: vi.fn(),
                onRemove: vi.fn(),
            }),
        ),
    );

describe('the Manage provider panel', () => {
    it.each([
        ['an API key', openAi],
        ['a local address', ollama],
        ['a sign-in', copilot],
    ])('offers the model, a test and removal for %s', (_name, shown) => {
        const view = panelOf(shown);

        expect(view).toContain('>Model<');
        expect(view).toContain('Choosing a model makes this the provider Dozu uses.');
        expect(view).toContain('>Test connection<');
        expect(view).toContain('>Remove provider<');
    });

    it('names the connection, and its kind only when that says something more', () => {
        expect(panelOf(openAi)).toMatch(/>Work key<.*>OpenAI</);
        expect(panelOf(ollama).match(/>Ollama</g)).toHaveLength(1);
    });

    it('says a sign-in is signed in and links to its usage page', () => {
        const view = panelOf(copilot);

        expect(view).toContain('>Signed in<');
        expect(view).toContain('href="https://github.com/settings/copilot"');
        expect(panelOf(openAi)).not.toContain('Signed in');
    });

    it('does not call a lost sign-in signed in', () => {
        const view = panelOf({ ...copilot, status: 'secret_missing' });

        expect(view).not.toContain('>Signed in<');
        expect(view).toContain('Dozu is no longer signed in here.');
    });

    it('never shows a key, even one a reply should not have carried', () => {
        const leaky = { ...openAi, apiKey: 'sk-never-show-this' } as ConnectionView;

        expect(panelOf(leaky)).not.toContain('sk-never-show-this');
    });
});
