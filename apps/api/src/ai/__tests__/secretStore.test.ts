/* eslint-disable no-undef */
import {
    createCachingSecretStore,
    createParentPortSecretStore,
    createUnavailableSecretStore,
    SecretStoreError,
    type ParentPortLike,
    type SecretStore,
} from '../secretStore';
import { SECRET_REPLY_MESSAGE, SECRET_REQUEST_MESSAGE, type SecretReply, type SecretRequest } from '../secretProtocol';

/** An Electron-like parentPort: messages come in as events with `.data`, and nothing answers unless the test does. */
function fakeParentPort() {
    const listeners: Array<(event: { data?: unknown }) => void> = [];
    const postMessage = jest.fn();
    const port: ParentPortLike = {
        on: (_event, listener) => {
            listeners.push(listener);
        },
        postMessage,
    };
    return {
        port,
        requests: () => postMessage.mock.calls.map(call => call[0] as SecretRequest),
        reply: (requestId: string, fields: Partial<SecretReply> = {}) =>
            listeners.forEach(listener =>
                listener({ data: { type: SECRET_REPLY_MESSAGE, requestId, ok: true, ...fields } })
            ),
        post: (data: unknown) => listeners.forEach(listener => listener({ data })),
    };
}

describe('createParentPortSecretStore', () => {
    it('sends a request with its own id and resolves with the reply that carries the same id', async () => {
        const { port, requests, reply } = fakeParentPort();
        const store = createParentPortSecretStore(port);

        const pending = store.get('conn-1');
        const [request] = requests();
        expect(request).toMatchObject({ type: SECRET_REQUEST_MESSAGE, op: 'get', id: 'conn-1' });
        expect(request.requestId).toEqual(expect.any(String));
        reply(request.requestId, { value: 'sk-secret' });

        expect(await pending).toEqual({ value: 'sk-secret' });
    });

    it('keeps two concurrent requests apart when they are answered out of order', async () => {
        const { port, requests, reply } = fakeParentPort();
        const store = createParentPortSecretStore(port);

        const first = store.get('a');
        const second = store.get('b');
        const [one, two] = requests();
        expect(one.requestId).not.toBe(two.requestId);
        reply(two.requestId, { value: 'value-b' });
        reply(one.requestId, { value: 'value-a' });

        expect(await first).toEqual({ value: 'value-a' });
        expect(await second).toEqual({ value: 'value-b' });
    });

    it('ignores messages that are not a reply, and replies nobody asked for', async () => {
        const { port, requests, reply, post } = fakeParentPort();
        const store = createParentPortSecretStore(port);

        const pending = store.get('a');
        post({ type: 'dozu:shutdown' });
        post(undefined);
        post({ type: SECRET_REPLY_MESSAGE }); // no requestId
        reply('some-other-request', { value: 'wrong' });
        reply(requests()[0].requestId, { value: 'right' });

        expect(await pending).toEqual({ value: 'right' });
    });

    it('returns the expiry of a token that expires', async () => {
        const { port, requests, reply } = fakeParentPort();
        const store = createParentPortSecretStore(port);

        const pending = store.get('a');
        reply(requests()[0].requestId, { value: 't', expiresAt: 1234 });

        expect(await pending).toEqual({ value: 't', expiresAt: 1234 });
    });

    it('sends put with the value, delete, status and describe, and reads their answers', async () => {
        const { port, requests, reply } = fakeParentPort();
        const store = createParentPortSecretStore(port);

        const put = store.put('a', 'sk-new');
        reply(requests()[0].requestId);
        await put;
        const del = store.delete('a');
        reply(requests()[1].requestId);
        await del;
        const status = store.status();
        reply(requests()[2].requestId, { status: { available: true, backend: 'dpapi' } });
        const described = store.describe();
        reply(requests()[3].requestId, { entries: [{ id: 'a', hint: '...1234' }] });

        expect(requests().map(r => [r.op, r.id, r.value])).toEqual([
            ['put', 'a', 'sk-new'],
            ['delete', 'a', undefined],
            ['status', undefined, undefined],
            ['describe', undefined, undefined],
        ]);
        expect(await status).toEqual({ available: true, backend: 'dpapi' });
        expect(await described).toEqual([{ id: 'a', hint: '...1234' }]);
    });

    it.each(['unavailable', 'missing', 'undecryptable', 'invalid'] as const)(
        'rejects with SecretStoreError "%s" when the Desktop App says so',
        async code => {
            const { port, requests, reply } = fakeParentPort();
            const store = createParentPortSecretStore(port);

            const pending = store.get('a');
            reply(requests()[0].requestId, { ok: false, error: code });

            await expect(pending).rejects.toBeInstanceOf(SecretStoreError);
            await expect(pending).rejects.toMatchObject({ code });
        }
    );

    it('treats a failed reply with no known reason as invalid', async () => {
        const { port, requests, reply } = fakeParentPort();
        const store = createParentPortSecretStore(port);

        const pending = store.get('a');
        reply(requests()[0].requestId, { ok: false });

        await expect(pending).rejects.toMatchObject({ name: 'SecretStoreError', code: 'invalid' });
    });

    it('does not put the secret of a put in the error it throws', async () => {
        const { port, requests, reply } = fakeParentPort();
        const store = createParentPortSecretStore(port);

        const pending = store.put('a', 'sk-very-secret');
        reply(requests()[0].requestId, { ok: false, error: 'invalid' });

        await expect(pending).rejects.not.toThrow(/sk-very-secret/);
    });

    describe('when the Desktop App does not answer', () => {
        beforeEach(() => jest.useFakeTimers());
        afterEach(() => jest.useRealTimers());

        it('gives up after 5 seconds with an "unavailable" error that says the Desktop App did not answer', async () => {
            const { port } = fakeParentPort();
            const store = createParentPortSecretStore(port);

            const pending = store.get('a');
            const outcome = expect(pending).rejects.toMatchObject({ code: 'unavailable', message: /Desktop App did not answer/ });
            await jest.advanceTimersByTimeAsync(4_999);
            await jest.advanceTimersByTimeAsync(1);

            await outcome;
        });

        it('forgets the request: a late reply changes nothing and the next request still works', async () => {
            const { port, requests, reply } = fakeParentPort();
            const store = createParentPortSecretStore(port);

            const late = store.get('a');
            const lateOutcome = expect(late).rejects.toMatchObject({ code: 'unavailable' });
            await jest.advanceTimersByTimeAsync(5_000);
            await lateOutcome;
            reply(requests()[0].requestId, { value: 'too-late' });

            const next = store.get('a');
            reply(requests()[1].requestId, { value: 'on-time' });
            expect(await next).toEqual({ value: 'on-time' });
            expect(jest.getTimerCount()).toBe(0);
        });
    });
});

describe('createCachingSecretStore', () => {
    const innerStore = (values: Record<string, Array<{ value: string; expiresAt?: number } | Error>>) => {
        const get = jest.fn(async (id: string) => {
            const next = values[id].shift()!;
            if (next instanceof Error) throw next;
            return next;
        });
        const inner: SecretStore = {
            status: jest.fn(async () => ({ available: true })),
            get,
            put: jest.fn(async () => undefined),
            delete: jest.fn(async () => undefined),
            describe: jest.fn(async () => []),
        };
        return { inner, get };
    };

    it('asks the Desktop App once per connection and then answers from memory', async () => {
        const { inner, get } = innerStore({ a: [{ value: 'one' }], b: [{ value: 'two' }] });
        const store = createCachingSecretStore(inner);

        expect(await store.get('a')).toEqual({ value: 'one' });
        expect(await store.get('a')).toEqual({ value: 'one' });
        expect(await store.get('b')).toEqual({ value: 'two' });

        expect(get).toHaveBeenCalledTimes(2);
    });

    it('drops the cached value when the secret is replaced', async () => {
        const { inner, get } = innerStore({ a: [{ value: 'old' }, { value: 'new' }] });
        const store = createCachingSecretStore(inner);
        await store.get('a');

        await store.put('a', 'new');

        expect(inner.put).toHaveBeenCalledWith('a', 'new');
        expect(await store.get('a')).toEqual({ value: 'new' });
        expect(get).toHaveBeenCalledTimes(2);
    });

    it('drops the cached value when the secret is deleted', async () => {
        const gone = new SecretStoreError('No secret is stored for this connection', 'missing');
        const { inner } = innerStore({ a: [{ value: 'old' }, gone] });
        const store = createCachingSecretStore(inner);
        await store.get('a');

        await store.delete('a');

        expect(inner.delete).toHaveBeenCalledWith('a');
        await expect(store.get('a')).rejects.toBe(gone);
    });

    it('leaves the other connections cached when one changes', async () => {
        const { inner, get } = innerStore({ a: [{ value: 'a1' }, { value: 'a2' }], b: [{ value: 'b1' }] });
        const store = createCachingSecretStore(inner);
        await store.get('a');
        await store.get('b');

        await store.put('a', 'a2');
        await store.get('b');

        expect(get).toHaveBeenCalledTimes(2);
    });

    it('asks again a minute before a token expires', async () => {
        let clock = 1_000_000;
        const { inner, get } = innerStore({
            a: [{ value: 't1', expiresAt: clock + 10 * 60_000 }, { value: 't2', expiresAt: clock + 70 * 60_000 }],
        });
        const store = createCachingSecretStore(inner, () => clock);

        expect(await store.get('a')).toMatchObject({ value: 't1' });
        clock += 9 * 60_000 - 1; // 61 s + 1 ms before expiry: still good
        expect(await store.get('a')).toMatchObject({ value: 't1' });
        clock += 1_001; // under a minute left: refresh
        expect(await store.get('a')).toMatchObject({ value: 't2' });

        expect(get).toHaveBeenCalledTimes(2);
    });

    it('never keeps a failure: the next call asks again', async () => {
        const down = new SecretStoreError('The Desktop App did not answer', 'unavailable');
        const { inner, get } = innerStore({ a: [down, { value: 'back' }] });
        const store = createCachingSecretStore(inner);

        await expect(store.get('a')).rejects.toBe(down);

        expect(await store.get('a')).toEqual({ value: 'back' });
        expect(get).toHaveBeenCalledTimes(2);
    });

    it('passes status and describe straight through', async () => {
        const { inner } = innerStore({});
        const store = createCachingSecretStore(inner);

        expect(await store.status()).toEqual({ available: true });
        expect(await store.describe()).toEqual([]);
    });
});

describe('createUnavailableSecretStore', () => {
    it('says it is unavailable and refuses to read or write', async () => {
        const store = createUnavailableSecretStore('Provider secrets need the Desktop App');

        expect(await store.status()).toEqual({ available: false });
        expect(await store.describe()).toEqual([]);
        await expect(store.get('a')).rejects.toMatchObject({ name: 'SecretStoreError', code: 'unavailable' });
        await expect(store.put('a', 'sk')).rejects.toMatchObject({ code: 'unavailable' });
        await expect(store.delete('a')).rejects.toMatchObject({ code: 'unavailable' });
    });
});
