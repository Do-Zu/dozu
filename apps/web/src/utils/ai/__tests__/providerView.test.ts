import { describe, expect, it } from 'vitest';

import type { ConnectionView } from '@/types/ai/providerConnection';

import { getMetaParts, getProviderMonogram, getProviderStatus, splitConnections } from '../providerView';

const connection = (changes: Partial<ConnectionView>): ConnectionView => ({
    id: 'c1',
    kind: 'openai',
    label: 'OpenAI',
    baseUrl: null,
    authType: 'api-key',
    keyHint: '…a1b2',
    status: 'ok',
    isDefault: false,
    selectedModel: null,
    ...changes,
});

const local = { kind: 'ollama', authType: 'none', keyHint: null, baseUrl: 'http://localhost:11434/v1' } as const;
const signedIn = { kind: 'copilot', authType: 'oauth', keyHint: null } as const;
const lost = { status: 'secret_missing' } as const;

describe('the connections on the AI Providers page', () => {
    it('sets the default apart and keeps the others in order', () => {
        const [a, b, c] = [
            connection({ id: 'a' }),
            connection({ id: 'b', isDefault: true }),
            connection({ id: 'c' }),
        ];

        expect(splitConnections([a, b, c])).toEqual({ inUse: b, others: [a, c] });
    });

    it('has none in use when there is no default', () => {
        const all = [connection({ id: 'a' }), connection({ id: 'b' })];

        expect(splitConnections(all)).toEqual({ inUse: null, others: all });
    });
});

describe('what the meta line says after the kind name', () => {
    it('is the key hint for an API key', () => {
        expect(getMetaParts(connection({}))).toEqual([{ key: 'keyHint', values: { hint: '…a1b2' } }]);
    });

    it('is that there is no key, and the address, for a local runner', () => {
        expect(getMetaParts(connection(local))).toEqual([
            { key: 'noKey' },
            { key: 'address', values: { address: 'http://localhost:11434/v1' } },
        ]);
    });

    it('keeps the address of a local runner that has a key', () => {
        const keyed = connection({ kind: 'openai-compatible', baseUrl: 'http://localhost:8000/v1' });

        expect(getMetaParts(keyed).map((part) => part.key)).toEqual(['keyHint', 'address']);
    });

    it('is that it is signed in for a sign-in', () => {
        expect(getMetaParts(connection(signedIn))).toEqual([{ key: 'signedIn' }]);
    });

    it('claims neither a key nor a sign-in that was lost', () => {
        expect(getMetaParts(connection({ ...lost, keyHint: null }))).toEqual([]);
        expect(getMetaParts(connection({ ...signedIn, ...lost }))).toEqual([]);
    });
});

describe('the status of a connection, first match wins', () => {
    const listed = { models: [{ id: 'a' }, { id: 'b' }] };
    const failed = { models: [], error: 'Could not reach it' };

    it('needs re-entering when the saved key is lost, whatever the model list says', () => {
        expect(getProviderStatus(connection(lost), failed)).toEqual({ type: 'needs-reentering' });
        expect(getProviderStatus(connection(lost), listed)).toEqual({ type: 'needs-reentering' });
    });

    it('asks to sign in again when the sign-in is lost', () => {
        expect(getProviderStatus(connection({ ...signedIn, ...lost }), failed)).toEqual({ type: 'sign-in-again' });
    });

    it('says the models were not listed when the Provider answered with an error', () => {
        expect(getProviderStatus(connection({}), failed)).toEqual({
            type: 'not-listed',
            message: 'Could not reach it',
        });
    });

    it('has no model yet when the Provider lists none', () => {
        expect(getProviderStatus(connection({}), { models: [] })).toEqual({ type: 'no-models', isLocalRunner: false });
        expect(getProviderStatus(connection(local), { models: [] })).toEqual({
            type: 'no-models',
            isLocalRunner: true,
        });
    });

    it('is connected with the number of models listed', () => {
        expect(getProviderStatus(connection({}), listed)).toEqual({ type: 'connected', count: 2 });
    });

    it('claims nothing when the listing failed', () => {
        expect(getProviderStatus(connection({}), undefined)).toBeNull();
    });
});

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
