import { randomUUID } from 'node:crypto';
import { SignInError, type DeviceCode, type SignInProvider } from './types';
import type { SignInVault } from './signin-vault';

export type SignInFailure = 'unknown' | 'busy' | 'cancelled' | 'unavailable' | 'failed';

export type SignInReply =
    | { ok: true; signInId: string; account?: string }
    | { ok: false; error: SignInFailure; message?: string };

export interface SignInHost {
    openInBrowser(url: string): Promise<void>;
    showCode(code: DeviceCode): void;
}

/**
 * What the UI can ask for, one sign-in at a time. No reply holds a token: the UI gets the id the tokens are stored
 * under and passes it to the Local Service, which creates the connection with that id.
 */
export function createSignInController(options: {
    vault: SignInVault;
    providers: readonly SignInProvider[];
    dataDir: string;
    newId?: () => string;
}) {
    const { vault, providers, dataDir } = options;
    const newId = options.newId ?? randomUUID;
    const mine = new Set<string>();
    let running: AbortController | null = null;

    return {
        kinds: (): string[] => providers.map((provider) => provider.kind),

        async start(kind: unknown, host: SignInHost): Promise<SignInReply> {
            const provider = providers.find((candidate) => candidate.kind === kind);
            if (!provider) return { ok: false, error: 'unknown' };
            if (running) return { ok: false, error: 'busy' };
            const abort = new AbortController();
            running = abort;
            try {
                // asked before the browser opens: there is no plaintext fallback
                if (!(await vault.status()).available) return { ok: false, error: 'unavailable' };

                const { tokens, account } = await provider.signIn({
                    dataDir,
                    signal: abort.signal,
                    openInBrowser: (url) => host.openInBrowser(url),
                    showCode: (code) => host.showCode(code),
                });
                if (abort.signal.aborted) return { ok: false, error: 'cancelled' };

                const signInId = newId();
                const saved = await vault.saveSignIn(signInId, provider.kind, tokens);
                if (!saved.ok) return { ok: false, error: 'unavailable' };
                mine.add(signInId);
                return account ? { ok: true, signInId, account } : { ok: true, signInId };
            } catch (error) {
                if (abort.signal.aborted) return { ok: false, error: 'cancelled' };
                return error instanceof SignInError
                    ? { ok: false, error: 'failed', message: error.message }
                    : { ok: false, error: 'failed' };
            } finally {
                running = null;
            }
        },

        cancel(): void {
            running?.abort();
        },

        /** Throws away a sign-in whose connection could not be created. Only ids handed out here. */
        async discard(signInId: unknown): Promise<void> {
            if (typeof signInId !== 'string' || !mine.delete(signInId)) return;
            await vault.delete(signInId);
        },
    };
}
