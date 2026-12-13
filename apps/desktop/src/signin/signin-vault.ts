import type { SecretVault, VaultResult } from '../secrets/secret-vault';
import { SignInExpiredError, type SignInProvider, type SignInTokens } from './types';

/**
 * The secret vault, taught about sign-ins. A sign-in is stored as one secret (marked by a prefix), but reading it
 * gives the Local Service only a fresh access token and when it expires: the refresh token never leaves this process.
 * API keys pass through unchanged.
 */
export interface SignInVault extends SecretVault {
    saveSignIn(id: string, kind: string, tokens: SignInTokens): Promise<VaultResult>;
}

const PREFIX = 'dozu-signin:v1:';
/** Refresh this early. Longer than the Local Service's own margin, so it never caches a token about to lapse. */
export const REFRESH_MARGIN_MS = 5 * 60_000;

interface Stored {
    kind: string;
    tokens: SignInTokens;
}

function decode(value: string): Stored | undefined {
    if (!value.startsWith(PREFIX)) return undefined;
    try {
        const stored = JSON.parse(value.slice(PREFIX.length)) as Stored;
        if (typeof stored.kind === 'string' && typeof stored.tokens?.accessToken === 'string') return stored;
    } catch {
        // falls through: damaged
    }
    return { kind: '', tokens: { accessToken: '' } };
}

export function createSignInVault(options: {
    vault: SecretVault;
    providers: readonly SignInProvider[];
    dataDir: string;
    now?: () => number;
}): SignInVault {
    const { vault, providers, dataDir } = options;
    const now = options.now ?? Date.now;
    const context = { dataDir };
    const providerOf = (kind: string) => providers.find((provider) => provider.kind === kind);

    // One operation at a time per id: two reads must not spend one rotating refresh token, and a refresh that is in
    // flight must not write back a sign-in that was just removed.
    const queues = new Map<string, Promise<unknown>>();
    const serial = <T>(id: string, run: () => Promise<T>): Promise<T> => {
        const result = (queues.get(id) ?? Promise.resolve()).then(run, run);
        queues.set(
            id,
            result.catch(() => undefined),
        );
        return result;
    };

    const write = (id: string, stored: Stored) => vault.put(id, `${PREFIX}${JSON.stringify(stored)}`, '…');

    const accessToken = (tokens: SignInTokens) =>
        tokens.expiresAt === undefined
            ? { ok: true as const, value: tokens.accessToken }
            : { ok: true as const, value: tokens.accessToken, expiresAt: tokens.expiresAt };

    const read = async (id: string): Promise<VaultResult<{ value: string; expiresAt?: number }>> => {
        const found = await vault.get(id);
        if (!found.ok) return found;
        const stored = decode(found.value);
        if (!stored) return found;

        const { tokens } = stored;
        const provider = providerOf(stored.kind);
        if (!provider) return { ok: false, error: 'signin_expired' };
        if (tokens.expiresAt === undefined || tokens.expiresAt - now() > REFRESH_MARGIN_MS) return accessToken(tokens);

        const stillValid = tokens.expiresAt > now();
        if (!tokens.refreshToken) return stillValid ? accessToken(tokens) : { ok: false, error: 'signin_expired' };

        let fresh: SignInTokens;
        try {
            const next = await provider.refresh(tokens, context);
            fresh = {
                ...next,
                refreshToken: next.refreshToken ?? tokens.refreshToken,
                data: next.data ?? tokens.data,
            };
        } catch (error) {
            if (error instanceof SignInExpiredError) return { ok: false, error: 'signin_expired' };
            // offline or a passing Provider failure: use what we have while it lasts
            return stillValid ? accessToken(tokens) : { ok: false, error: 'unavailable' };
        }
        const saved = await write(id, { kind: stored.kind, tokens: fresh });
        return saved.ok ? accessToken(fresh) : saved;
    };

    return {
        status: () => vault.status(),
        describe: () => vault.describe(),

        // the Local Service stores API keys only; a sign-in is written by this process
        put: (id, value, hint) =>
            serial(id, async (): Promise<VaultResult> => {
                if (value.startsWith(PREFIX)) return { ok: false, error: 'invalid' };
                return vault.put(id, value, hint);
            }),

        saveSignIn: (id, kind, tokens) => serial(id, () => write(id, { kind, tokens })),

        get: (id) => serial(id, () => read(id)),

        delete: (id) =>
            serial(id, async () => {
                const found = await vault.get(id);
                const stored = found.ok ? decode(found.value) : undefined;
                const removed = await vault.delete(id);
                // not awaited: the Local Service waits only a few seconds, and an offline Provider must not block removal
                if (removed.ok && stored) {
                    void providerOf(stored.kind)
                        ?.revoke?.(stored.tokens, context)
                        .catch(() => undefined);
                }
                return removed;
            }),
    };
}
