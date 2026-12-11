import { describe, expect, it } from 'vitest';
import { handleSecretRequest } from '../src/secrets/secret-channel';
import { SECRET_REPLY_MESSAGE, SECRET_REQUEST_MESSAGE } from '../src/secrets/secret-protocol';
import type { SecretVault } from '../src/secrets/secret-vault';

const SECRET = 'sk-live-very-secret-value-9876';

const fakeVault = (over: Partial<SecretVault> = {}): SecretVault & { calls: unknown[][] } => {
    const calls: unknown[][] = [];
    const rec = <T>(name: string, result: T) => async (...args: unknown[]) => {
        calls.push([name, ...args]);
        return result;
    };
    return {
        calls,
        status: rec('status', { available: true, backend: 'gnome_libsecret' }),
        put: rec('put', { ok: true as const }),
        get: rec('get', { ok: true as const, value: SECRET }),
        delete: rec('delete', { ok: true as const }),
        describe: rec('describe', [{ id: 'a', hint: '…9876' }]),
        ...over,
    } as SecretVault & { calls: unknown[][] };
};

const request = (o: Record<string, unknown>) => ({ type: SECRET_REQUEST_MESSAGE, requestId: 'r1', ...o });

describe('handleSecretRequest', () => {
    it('answers status', async () => {
        expect(await handleSecretRequest(fakeVault(), request({ op: 'status' }))).toEqual({
            type: SECRET_REPLY_MESSAGE,
            requestId: 'r1',
            ok: true,
            status: { available: true, backend: 'gnome_libsecret' },
        });
    });

    it('puts a secret and answers ok without echoing it', async () => {
        const vault = fakeVault();
        const reply = await handleSecretRequest(vault, request({ op: 'put', id: 'a', value: SECRET }));
        expect(reply).toEqual({ type: SECRET_REPLY_MESSAGE, requestId: 'r1', ok: true });
        expect(vault.calls).toEqual([['put', 'a', SECRET]]);
    });

    it('gets a secret', async () => {
        expect(await handleSecretRequest(fakeVault(), request({ op: 'get', id: 'a' }))).toEqual({
            type: SECRET_REPLY_MESSAGE,
            requestId: 'r1',
            ok: true,
            value: SECRET,
        });
    });

    it('deletes a secret', async () => {
        const vault = fakeVault();
        expect(await handleSecretRequest(vault, request({ op: 'delete', id: 'a' }))).toMatchObject({ ok: true, requestId: 'r1' });
        expect(vault.calls).toEqual([['delete', 'a']]);
    });

    it('describes ids and hints', async () => {
        const reply = await handleSecretRequest(fakeVault(), request({ op: 'describe' }));
        expect(reply).toMatchObject({ ok: true, entries: [{ id: 'a', hint: '…9876' }] });
        expect(JSON.stringify(reply)).not.toContain(SECRET);
    });

    it.each(['unavailable', 'missing', 'undecryptable', 'invalid'] as const)('maps the vault error %s', async (error) => {
        const vault = fakeVault({
            put: async () => ({ ok: false, error }),
            get: async () => ({ ok: false, error }),
            delete: async () => ({ ok: false, error }),
        });
        for (const op of ['put', 'get', 'delete']) {
            expect(await handleSecretRequest(vault, request({ op, id: 'a', value: SECRET }))).toEqual({
                type: SECRET_REPLY_MESSAGE,
                requestId: 'r1',
                ok: false,
                error,
            });
        }
    });

    it('ignores messages that are not secret requests', async () => {
        const vault = fakeVault();
        for (const m of [undefined, null, 'x', 5, [], {}, { type: 'dozu:shutdown-supported' }, { type: SECRET_REPLY_MESSAGE, requestId: 'r' }]) {
            expect(await handleSecretRequest(vault, m)).toBeNull();
        }
        expect(vault.calls).toEqual([]);
    });

    it('answers a badly shaped request with invalid and does not call the vault', async () => {
        const vault = fakeVault();
        const bad: unknown[] = [
            request({ op: 'steal' }),
            request({ op: 5 }),
            request({}),
            request({ op: 'put', id: 'a' }),
            request({ op: 'put', value: SECRET }),
            request({ op: 'put', id: 'a', value: 12 }),
            request({ op: 'get' }),
            request({ op: 'get', id: 7 }),
            request({ op: 'delete' }),
            request({ op: 'status', requestId: 42 }),
        ];
        for (const m of bad) {
            const reply = await handleSecretRequest(vault, m);
            expect(reply).toMatchObject({ type: SECRET_REPLY_MESSAGE, ok: false, error: 'invalid' });
        }
        expect(vault.calls).toEqual([]);
    });

    it('keeps the request id of a badly shaped request', async () => {
        expect(await handleSecretRequest(fakeVault(), request({ op: 'put', id: 'a', requestId: 'zz' }))).toMatchObject({ requestId: 'zz', error: 'invalid' });
    });

    it('never throws, and an error never carries the secret', async () => {
        const vault = fakeVault({
            put: async (_id, value) => {
                throw new Error(`disk full while writing ${value}`);
            },
        });
        const reply = await handleSecretRequest(vault, request({ op: 'put', id: 'a', value: SECRET }));
        expect(reply).toEqual({ type: SECRET_REPLY_MESSAGE, requestId: 'r1', ok: false, error: 'unavailable' });
        expect(JSON.stringify(reply)).not.toContain(SECRET);
    });
});
