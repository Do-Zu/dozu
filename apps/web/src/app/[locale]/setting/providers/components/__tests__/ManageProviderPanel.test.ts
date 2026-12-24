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

const panelOf = (
    shown: ConnectionView,
    initialEditing?: 'api-key',
    listFailure?: { message: string; onRetry: () => Promise<void> },
) =>
    renderToStaticMarkup(
        createElement(
            Sheet,
            { open: true },
            createElement(ManageProviderPanelContent, {
                connection: shown,
                modelsState: listFailure ? undefined : { models: [{ id: 'gpt-5' }] },
                listFailure,
                onSelectModel: vi.fn(),
                onTest: vi.fn(),
                onRemove: vi.fn(),
                onUpdate: vi.fn(),
                initialEditing,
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

    it.each([
        ['an API key', openAi],
        ['a local address', ollama],
        ['a sign-in', copilot],
    ])('lets %s be renamed, with nothing to save yet', (_name, shown) => {
        expect(panelOf(shown)).toMatch(new RegExp(`<input[^>]*value="${shown.label}"`));
        expect(panelOf(shown)).toMatch(/<button[^>]*disabled=""[^>]*>Save</);
    });

    it('offers to replace the key of an API-key connection, showing only its hint', () => {
        const view = panelOf(openAi);

        expect(view).toContain('>Key …a1b2<');
        expect(view).toContain('>Replace key<');
        expect(view).not.toContain('>Edit address<');
        expect(view).not.toContain('type="password"');
    });

    it('offers to edit the address of a local runner, and no key to replace', () => {
        const view = panelOf({ ...ollama, baseUrl: 'http://localhost:11434/v1' });

        expect(view).toContain('>http://localhost:11434/v1<');
        expect(view).toContain('>Edit address<');
        expect(view).not.toContain('>Replace key<');
    });

    it('offers both for a local runner that has a key', () => {
        const view = panelOf({ ...openAi, kind: 'openai-compatible', baseUrl: 'http://localhost:8000/v1' });

        expect(view).toContain('>Replace key<');
        expect(view).toContain('>Edit address<');
    });

    it('offers neither for a sign-in', () => {
        const view = panelOf(copilot);

        expect(view).not.toContain('>Replace key<');
        expect(view).not.toContain('>Edit address<');
    });

    it('opens with an empty key field when asked to replace the key', () => {
        const view = panelOf({ ...openAi, status: 'secret_missing', keyHint: null }, 'api-key');

        expect(view).toMatch(/<input[^>]*type="password"[^>]*value=""/);
        expect(view).toContain('The new key is tested before it is saved.');
        expect(view).toContain('>Cancel<');
    });

    it('says the models could not be listed and offers to try again, with no model saved', () => {
        const view = panelOf({ ...openAi, selectedModel: null }, undefined, {
            message: 'The Local Service did not answer.',
            onRetry: vi.fn(),
        });

        expect(view).toContain('Could not list the models: The Local Service did not answer.');
        expect(view).toContain('>Try again<');
    });
});
