import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type { ConnectionView } from '@/types/ai/providerConnection';

import en from '../../../../../../../messages/en/providers.json';
import InUseCard from '../InUseCard';
import ProviderList from '../ProviderList';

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

const actions = { onSelectModel: vi.fn(), onManage: vi.fn(), onReplaceKey: vi.fn() };
const listed = { models: [{ id: 'gpt-5' }] };

const cardOf = (shown: ConnectionView, modelsState = listed) =>
    renderToStaticMarkup(createElement(InUseCard, { connection: shown, modelsState, ...actions }));

const listOf = (connections: ConnectionView[], hasDefault = true) =>
    renderToStaticMarkup(
        createElement(ProviderList, {
            connections,
            modelsByConnection: { c1: listed },
            hasDefault,
            ...actions,
        }),
    );

describe('the In use card', () => {
    it('shows the connection, what it is connected with, its status and its model', () => {
        const view = cardOf(connection({ isDefault: true }));

        expect(view).toContain('aria-label="In use"');
        expect(view).toContain('>Work key<');
        expect(view).toContain('OpenAI · Key …a1b2');
        expect(view).toContain('Connected · 1 model');
        expect(view).toContain('aria-label="Manage Work key"');
        expect(view).toContain('>Model<');
    });

    it('asks for a model when it has none', () => {
        expect(cardOf(connection({ selectedModel: null }))).toContain(
            'Choose a model to start using this provider.',
        );
    });

    it('says why there is nothing to choose, once', () => {
        const view = cardOf(connection({ selectedModel: null }), { models: [] });

        expect(view).toContain('No model yet');
        expect(view.match(/No models found for this provider\./g)).toHaveLength(1);
    });

    it('gives a listing error once, and keeps the saved model', () => {
        const view = cardOf(connection({}), { models: [], error: 'timed out' } as typeof listed);

        expect(view).toContain('Models not listed');
        expect(view.match(/Could not list the models: timed out/g)).toHaveLength(1);
        expect(view).toContain('>Model<');
    });
});

describe('the In use card when the models could not be listed at all', () => {
    const cardWithout = (shown: ConnectionView) =>
        renderToStaticMarkup(
            createElement(InUseCard, {
                connection: shown,
                modelsState: undefined,
                listFailure: { message: 'The Local Service did not answer.', onRetry: vi.fn() },
                ...actions,
            }),
        );

    it.each([
        ['no model saved', null],
        ['a saved model', 'gpt-5'],
    ])('says so and offers to try again, with %s', (_name, selectedModel) => {
        const view = cardWithout(connection({ isDefault: true, selectedModel }));

        expect(view).toContain('Could not list the models: The Local Service did not answer.');
        expect(view).toContain('>Try again<');
        // Nothing is claimed about the connection itself.
        expect(view).not.toContain('Models not listed');
    });
});

describe('the list of other providers', () => {
    it('is headed "Other providers" beside one in use, and "Providers" without', () => {
        expect(listOf([connection({})])).toContain('>Other providers<');
        expect(listOf([connection({})], false)).toContain('>Providers<');
    });

    it('offers to use a connection that has a model', () => {
        const view = listOf([connection({})]);

        expect(view).toContain('aria-label="Use Work key"');
        expect(view).toContain('>gpt-5<');
        expect(view).not.toContain('>Choose a model<');
    });

    it('offers to choose a model for one that has none', () => {
        const view = listOf([connection({ selectedModel: null })]);

        expect(view).toContain('>No model yet<');
        expect(view).toContain('>Choose a model<');
        expect(view).not.toContain('aria-label="Use Work key"');
    });

    it('offers neither when the saved key is lost, and says why', () => {
        const view = listOf([connection({ status: 'secret_missing', keyHint: null })]);

        expect(view).toContain('Needs re-entering');
        expect(view).toContain('Enter it again.');
        expect(view).toContain('>Replace key<');
        expect(view).not.toContain('aria-label="Use Work key"');
        expect(view).not.toContain('>Choose a model<');
    });

    it.each([
        ['Needs re-entering', connection({ status: 'secret_missing', keyHint: null })],
        ['Sign in again', connection({ authType: 'oauth', status: 'secret_missing', keyHint: null })],
    ])('shows "%s" in the error colour', (pill, shown) => {
        expect(listOf([shown])).toMatch(new RegExp(`class="[^"]*bg-destructive-soft[^"]*">${pill}<`));
    });

    it('claims no status when the models could not be asked for', () => {
        const view = listOf([connection({ id: 'unlisted' })]);

        expect(view).not.toContain('Connected');
    });

    it('is nothing when there is no other connection', () => {
        expect(listOf([])).toBe('');
    });

    it('offers no key to replace for a lost sign-in', () => {
        const view = listOf([connection({ authType: 'oauth', status: 'secret_missing', keyHint: null })]);

        expect(view).toContain('Sign in again');
        expect(view).not.toContain('>Replace key<');
    });

    it('offers to replace a lost key on the In use card too', () => {
        expect(cardOf(connection({ status: 'secret_missing', keyHint: null }))).toContain('>Replace key<');
    });
});
