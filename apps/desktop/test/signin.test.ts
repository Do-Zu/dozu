import { beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSecretVault } from '../src/secrets/secret-vault';
import { createSignInController } from '../src/signin/signin-controller';
import { createSignInVault, REFRESH_MARGIN_MS } from '../src/signin/signin-vault';
import { SignInError, SignInExpiredError, type SignInProvider } from '../src/signin/types';

const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (text: string) => Buffer.from(`enc:${text}`),
    decryptString: (buffer: Buffer) => buffer.toString().slice(4),
};
const ID = 'conn-1';
const HOUR = 60 * 60_000;

let dir: string;
let file: string;
let time: number;
let provider: SignInProvider & { refresh: ReturnType<typeof vi.fn>; revoke: ReturnType<typeof vi.fn> };

beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-signin-'));
    file = path.join(dir, 'provider-secrets.json');
    time = 1_000_000;
    provider = {
        kind: 'fake',
        signIn: async () => ({
            tokens: { accessToken: 'access-1', refreshToken: 'refresh-token-1', expiresAt: time + HOUR },
            account: 'learner',
        }),
        refresh: vi.fn(async () => ({ accessToken: 'access-2', expiresAt: time + HOUR })),
        revoke: vi.fn(async () => undefined),
    };
});

const makeVault = (providers: SignInProvider[] = [provider]) =>
    createSignInVault({
        vault: createSecretVault({ safeStorage, file }),
        providers,
        dataDir: dir,
        now: () => time,
    });

const signedIn = async () => {
    const vault = makeVault();
    await vault.saveSignIn(ID, 'fake', { accessToken: 'access-1', refreshToken: 'refresh-token-1', expiresAt: time + HOUR });
    return vault;
};

describe('sign-in vault', () => {
    it('gives the Local Service the access token and its expiry, never the refresh token', async () => {
        const vault = await signedIn();

        expect(await vault.get(ID)).toEqual({ ok: true, value: 'access-1', expiresAt: time + HOUR });
        expect(provider.refresh).not.toHaveBeenCalled();
        expect(await vault.describe()).toEqual([{ id: ID, hint: '…' }]);
    });

    it('passes API keys through unchanged, and refuses a forged sign-in from the Local Service', async () => {
        const vault = makeVault();
        await vault.put(ID, 'sk-test-key-1234');

        expect(await vault.get(ID)).toEqual({ ok: true, value: 'sk-test-key-1234' });
        expect(await vault.put(ID, 'dozu-signin:v1:{}')).toEqual({ ok: false, error: 'invalid' });
    });

    it('refreshes a token about to expire, once for concurrent reads, and keeps the refresh token', async () => {
        const vault = await signedIn();
        time += HOUR - REFRESH_MARGIN_MS + 1;

        const [a, b] = await Promise.all([vault.get(ID), vault.get(ID)]);

        expect(a).toEqual({ ok: true, value: 'access-2', expiresAt: time + HOUR });
        expect(b).toEqual(a);
        expect(provider.refresh).toHaveBeenCalledTimes(1);
        time += HOUR;
        await vault.get(ID);
        expect(provider.refresh.mock.calls[1][0]).toMatchObject({ refreshToken: 'refresh-token-1' });
    });

    it('says to sign in again when the refresh is refused', async () => {
        const vault = await signedIn();
        time += 2 * HOUR;
        provider.refresh.mockRejectedValueOnce(new SignInExpiredError());

        expect(await vault.get(ID)).toEqual({ ok: false, error: 'signin_expired' });
    });

    it('rides out a failed refresh while the token is still valid', async () => {
        const vault = await signedIn();
        provider.refresh.mockRejectedValue(new Error('offline'));
        time += HOUR - 1000;

        expect(await vault.get(ID)).toMatchObject({ ok: true, value: 'access-1' });
        time += 2000;
        expect(await vault.get(ID)).toEqual({ ok: false, error: 'unavailable' });
    });

    it('removes the sign-in and revokes it at the Provider', async () => {
        const vault = await signedIn();

        expect(await vault.delete(ID)).toEqual({ ok: true });

        expect(await vault.get(ID)).toEqual({ ok: false, error: 'missing' });
        expect(provider.revoke).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'access-1' }), {
            dataDir: dir,
        });
    });
});

describe('sign-in controller', () => {
    const host = { openInBrowser: vi.fn(async () => undefined), showCode: vi.fn() };
    const make = (providers: SignInProvider[] = [provider]) => {
        const vault = makeVault(providers);
        return { vault, controller: createSignInController({ vault, providers, dataDir: dir, newId: () => ID }) };
    };

    it('stores the tokens and replies with their id and the account, no token', async () => {
        const { vault, controller } = make();

        const reply = await controller.start('fake', host);

        expect(reply).toEqual({ ok: true, signInId: ID, account: 'learner' });
        expect(await vault.get(ID)).toMatchObject({ value: 'access-1' });
        expect(controller.kinds()).toEqual(['fake']);
    });

    it('refuses an unknown kind and a second sign-in at the same time, and can be cancelled', async () => {
        const waiting: SignInProvider = {
            ...provider,
            signIn: ({ signal }) =>
                new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))),
        };
        const { controller } = make([waiting]);

        expect(await controller.start('nope', host)).toEqual({ ok: false, error: 'unknown' });
        const first = controller.start('fake', host);
        expect(await controller.start('fake', host)).toEqual({ ok: false, error: 'busy' });
        await new Promise((resolve) => setImmediate(resolve));
        controller.cancel();

        expect(await first).toEqual({ ok: false, error: 'cancelled' });
    });

    it('passes on only a message meant for the Learner', async () => {
        const failing = (error: Error): SignInProvider => ({ ...provider, signIn: async () => Promise.reject(error) });

        expect(await make([failing(new SignInError('Your plan is not eligible'))]).controller.start('fake', host)).toEqual(
            { ok: false, error: 'failed', message: 'Your plan is not eligible' },
        );
        expect(await make([failing(new Error('token=abc'))]).controller.start('fake', host)).toEqual({
            ok: false,
            error: 'failed',
        });
    });

    it('discards only a sign-in it handed out', async () => {
        const { vault, controller } = make();
        await vault.put('other', 'sk-test-key-1234');
        await controller.start('fake', host);

        await controller.discard('other');
        await controller.discard(ID);

        expect((await vault.get('other')).ok).toBe(true);
        expect((await vault.get(ID)).ok).toBe(false);
    });
});
