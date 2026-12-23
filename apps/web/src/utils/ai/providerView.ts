import { findPreset } from '@/constants/providerPresets';
import type { ConnectionModelsState } from '@/hooks/ai/useProviderConnections';
import type { ConnectionView } from '@/types/ai/providerConnection';

/** How the AI Providers page reads a Provider Connection. Pure functions, so the rules are tested on their own. */

const MONOGRAMS = new Map<string, string>([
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
]);

/** The two letters that stand for a Provider kind. */
export const getProviderMonogram = (kind: string): string =>
    MONOGRAMS.get(kind) ?? kind.slice(0, 1).toUpperCase() + kind.slice(1, 2).toLowerCase();

/** The connection Dozu uses (the default), and the rest in the order they were listed. */
export const splitConnections = (
    connections: ConnectionView[],
): { inUse: ConnectionView | null; others: ConnectionView[] } => ({
    inUse: connections.find((connection) => connection.isDefault) ?? null,
    others: connections.filter((connection) => !connection.isDefault),
});

/** One part of the meta line: a key under `providers.card`, with its values. */
export type MetaPart =
    | { key: 'keyHint'; values: { hint: string } }
    | { key: 'noKey' }
    | { key: 'signedIn' }
    | { key: 'address'; values: { address: string } };

/** What the meta line says after the kind name: how the Learner is connected, and where to. */
export const getMetaParts = (connection: ConnectionView): MetaPart[] => {
    const parts: MetaPart[] = [];
    const isLost = connection.status === 'secret_missing';

    if (connection.keyHint) parts.push({ key: 'keyHint', values: { hint: connection.keyHint } });
    else if (connection.authType === 'none') parts.push({ key: 'noKey' });
    else if (connection.authType === 'oauth' && !isLost) parts.push({ key: 'signedIn' });

    if (connection.baseUrl) parts.push({ key: 'address', values: { address: connection.baseUrl } });
    return parts;
};

export type ProviderStatus =
    | { type: 'needs-reentering' }
    | { type: 'sign-in-again' }
    | { type: 'not-listed'; message: string }
    | { type: 'no-models'; isLocalRunner: boolean }
    | { type: 'connected'; count: number };

/**
 * What can truthfully be said about a connection, first match wins. `models` is undefined when the model list could not
 * be asked for, and then nothing is claimed.
 */
export const getProviderStatus = (
    connection: ConnectionView,
    models: ConnectionModelsState | undefined,
): ProviderStatus | null => {
    if (connection.status === 'secret_missing') {
        return { type: connection.authType === 'oauth' ? 'sign-in-again' : 'needs-reentering' };
    }
    if (!models) return null;
    if (models.error) return { type: 'not-listed', message: models.error };
    if (models.models.length === 0) {
        return { type: 'no-models', isLocalRunner: findPreset(connection.kind)?.authMode === 'local' };
    }
    return { type: 'connected', count: models.models.length };
};
