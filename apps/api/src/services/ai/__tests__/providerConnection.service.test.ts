/* eslint-disable no-undef */
import { randomUUID } from 'node:crypto';
import type { ProviderConnectionRepo, ProviderConnectionRow } from '@/repositories/ai/providerConnection.repo';
import type { SecretStore } from '@/ai/secretStore';
import { SecretStoreError } from '@/ai/secretStore';
import { createProviderConnectionService } from '../providerConnection.service';
import logger from '@/utils/logger';

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

// A sign-in Provider stand-in, so these rules are tested without any real one.
jest.mock('@/ai/providers/chatgpt', () => ({
    chatgpt: {
        kind: 'chatgpt',
        auth: 'oauth',
        createModel: async () => ({}),
        listModels: async ({ apiKey }: { apiKey?: string }) => [{ id: `seen-${apiKey}` }],
        capabilities: () => ({ structured: 'prompt' }),
    },
}));

const KEY = 'sk-SECRET-VALUE-1234';

interface Harness {
    calls: string[];
    rows: ProviderConnectionRow[];
    secrets: Map<string, string>;
    fetched: Array<{ url: string; headers: Record<string, string> }>;
    service: ReturnType<typeof createProviderConnectionService>;
    storage: { available: boolean; reachable: boolean; failPut: boolean; failDelete: boolean };
    failInsert: { error?: Error };
    failGet: { error?: Error };
    /** Answers the next model-list requests. A function gets the url. */
    answer: (handler: (url: string) => { status: number; body?: unknown } | Error) => void;
}

const okModels = { data: [{ id: 'model-a' }, { id: 'model-b' }] };

function makeHarness({ withStore = true }: { withStore?: boolean } = {}): Harness {
    const calls: string[] = [];
    const rows: ProviderConnectionRow[] = [];
    const secrets = new Map<string, string>();
    const fetched: Harness['fetched'] = [];
    const storage = { available: true, reachable: true, failPut: false, failDelete: false };
    const failInsert: Harness['failInsert'] = {};
    const failGet: Harness['failGet'] = {};
    let handler: (url: string) => { status: number; body?: unknown } | Error = () => ({ status: 200, body: okModels });

    const clearDefault = (except: string) => rows.forEach(row => row.id !== except && (row.isDefault = false));

    const repo: ProviderConnectionRepo = {
        list: async () => [...rows],
        getById: async id => rows.find(row => row.id === id),
        getDefault: async () => rows.find(row => row.isDefault),
        insert: async values => {
            calls.push('insert');
            if (failInsert.error) throw failInsert.error;
            const row: ProviderConnectionRow = {
                id: values.id ?? randomUUID(),
                kind: values.kind,
                label: values.label,
                baseUrl: values.baseUrl ?? null,
                authType: values.authType ?? 'none',
                selectedModel: values.selectedModel ?? null,
                isDefault: values.isDefault ?? false,
                createdAt: new Date(),
                updatedAt: new Date(),
            };
            rows.push(row);
            return row;
        },
        update: async (id, patch) => {
            calls.push('update');
            const row = rows.find(candidate => candidate.id === id);
            if (!row) return undefined;
            Object.assign(row, patch);
            return row;
        },
        remove: async id => {
            calls.push('remove');
            const index = rows.findIndex(row => row.id === id);
            if (index < 0) return false;
            rows.splice(index, 1);
            return true;
        },
        setDefault: async (id, selectedModel) => {
            calls.push('setDefault');
            const row = rows.find(candidate => candidate.id === id);
            if (!row) return undefined;
            clearDefault(id);
            row.isDefault = true;
            if (selectedModel !== undefined) row.selectedModel = selectedModel;
            return row;
        },
        promoteNextDefault: async () => {
            calls.push('promoteNextDefault');
            if (rows.length > 0 && !rows.some(row => row.isDefault)) rows[0].isDefault = true;
            return rows.find(row => row.isDefault);
        },
    };

    const store: SecretStore = {
        status: async () => {
            if (!storage.reachable) throw new SecretStoreError('The Desktop App did not answer', 'unavailable');
            return { available: storage.available, backend: 'dpapi' };
        },
        get: async id => {
            if (failGet.error) throw failGet.error;
            const value = secrets.get(id);
            if (value === undefined) throw new SecretStoreError('No secret is stored for this connection', 'missing');
            return { value };
        },
        put: async (id, value) => {
            calls.push('put');
            if (storage.failPut) throw new Error(`could not write ${value}`);
            secrets.set(id, value);
        },
        delete: async id => {
            calls.push('delete');
            if (storage.failDelete) throw new SecretStoreError('unavailable', 'unavailable');
            secrets.delete(id);
        },
        describe: async () => [...secrets.entries()].map(([id, value]) => ({ id, hint: value.slice(-4) })),
    };

    const service = createProviderConnectionService({
        repo,
        getSecrets: () => {
            if (!withStore) throw new Error('Provider secrets need the Desktop App');
            return store;
        },
        fetchImpl: async (url, init) => {
            calls.push('fetch');
            fetched.push({ url, headers: init.headers });
            const answer = handler(url);
            if (answer instanceof Error) throw answer;
            return { ok: answer.status >= 200 && answer.status < 300, status: answer.status, json: async () => answer.body };
        },
    });

    return {
        calls,
        rows,
        secrets,
        fetched,
        service,
        storage,
        failInsert,
        failGet,
        answer: next => {
            handler = next;
        },
    };
}

const addOpenAi = (h: Harness, extra: Record<string, unknown> = {}) =>
    h.service.add({ kind: 'openai', label: 'My OpenAI', apiKey: KEY, ...extra });

const rejects = (promise: Promise<unknown>, expected: { statusCode: number; errorCode?: string }) =>
    expect(promise).rejects.toMatchObject(expected);

describe('add', () => {
    it('tests the key, stores it, then saves the row (in that order) and answers without the key', async () => {
        const h = makeHarness();

        const result = await addOpenAi(h);

        expect(h.calls).toEqual(['fetch', 'put', 'insert']);
        expect(result.models).toEqual([{ id: 'model-a' }, { id: 'model-b' }]);
        expect(result.connection).toMatchObject({
            kind: 'openai',
            label: 'My OpenAI',
            baseUrl: null,
            authType: 'api-key',
            keyHint: '1234',
            status: 'ok',
            isDefault: true,
            selectedModel: null,
        });
        expect(h.secrets.get(result.connection.id)).toBe(KEY);
        expect(h.fetched[0].headers.Authorization).toBe(`Bearer ${KEY}`);
        expect(JSON.stringify(h.rows)).not.toContain(KEY);
    });

    it('makes the first connection the default and later ones not, unless makeDefault is set', async () => {
        const h = makeHarness();
        await addOpenAi(h);

        const second = await addOpenAi(h, { label: 'Second' });
        const third = await addOpenAi(h, { label: 'Third', makeDefault: true });

        expect(second.connection.isDefault).toBe(false);
        expect(third.connection.isDefault).toBe(true);
        expect(h.rows.filter(row => row.isDefault).map(row => row.label)).toEqual(['Third']);
    });

    it('adds a local runner without a key and stores no secret', async () => {
        const h = makeHarness();

        const result = await h.service.add({ kind: 'openai-compatible', label: 'Ollama', baseUrl: 'http://localhost:11434/v1/' });

        expect(h.calls).toEqual(['fetch', 'insert']);
        expect(result.connection).toMatchObject({
            baseUrl: 'http://localhost:11434/v1',
            authType: 'none',
            keyHint: null,
            status: 'ok',
        });
        expect(h.fetched[0].url).toBe('http://localhost:11434/v1/models');
    });

    it('takes the key back out when the row cannot be saved, and rethrows', async () => {
        const h = makeHarness();
        h.failInsert.error = new Error('disk full');

        await expect(addOpenAi(h)).rejects.toThrow('disk full');

        expect(h.calls).toEqual(['fetch', 'put', 'insert', 'delete']);
        expect(h.secrets.size).toBe(0);
    });

    it('still rethrows the insert error when the key cannot be taken back out', async () => {
        const h = makeHarness();
        h.failInsert.error = new Error('disk full');
        h.storage.failDelete = true;

        await expect(addOpenAi(h)).rejects.toThrow('disk full');
        expect(logger.warn).toHaveBeenCalled();
    });

    it('answers 503 SECRET_STORAGE_UNAVAILABLE and writes nothing when the computer cannot encrypt', async () => {
        const h = makeHarness();
        h.storage.available = false;

        const failure = addOpenAi(h);

        await rejects(failure, { statusCode: 503, errorCode: 'SECRET_STORAGE_UNAVAILABLE' });
        await expect(failure).rejects.toThrow(/cannot encrypt secrets/);
        await expect(failure).rejects.toThrow(/Local addresses without a key still work/);
        expect(h.calls).toEqual([]);
        expect(h.rows).toEqual([]);
    });

    it('answers 503 too when there is no secret store or the Desktop App does not answer', async () => {
        const none = makeHarness({ withStore: false });
        await rejects(addOpenAi(none), { statusCode: 503, errorCode: 'SECRET_STORAGE_UNAVAILABLE' });

        const silent = makeHarness();
        silent.storage.reachable = false;
        await rejects(addOpenAi(silent), { statusCode: 503, errorCode: 'SECRET_STORAGE_UNAVAILABLE' });
        expect(none.calls).toEqual([]);
        expect(silent.calls).toEqual([]);
    });

    it('still adds a local address without a key when storage is unavailable', async () => {
        const h = makeHarness({ withStore: false });

        const result = await h.service.add({ kind: 'openai-compatible', label: 'Local', baseUrl: 'http://127.0.0.1:1234' });

        expect(result.connection.authType).toBe('none');
        expect(h.rows).toHaveLength(1);
    });

    it('answers 503 and saves nothing when the key could not be written', async () => {
        const h = makeHarness();
        h.storage.failPut = true;

        await rejects(addOpenAi(h), { statusCode: 503, errorCode: 'SECRET_STORAGE_UNAVAILABLE' });
        expect(h.rows).toEqual([]);
    });

    it('answers 422 provider_rejected_key for a wrong key and writes nothing', async () => {
        const h = makeHarness();
        h.answer(() => ({ status: 401 }));

        const failure = addOpenAi(h);

        await rejects(failure, { statusCode: 422, errorCode: 'provider_rejected_key' });
        await expect(failure).rejects.toThrow('The provider rejected this key. Check that you copied it completely.');
        expect(h.calls).toEqual(['fetch']);
        expect(h.rows).toEqual([]);
    });

    it.each([
        [403, 'provider_rejected_key'],
        [429, 'provider_rate_limited'],
        [500, 'provider_error'],
        [502, 'provider_error'],
    ])('maps a provider answer of %i to %s', async (status, code) => {
        const h = makeHarness();
        h.answer(() => ({ status }));

        await rejects(addOpenAi(h), { statusCode: 422, errorCode: code });
    });

    it('maps a failed connection to provider_unreachable', async () => {
        const h = makeHarness();
        h.answer(() => new Error(`ECONNREFUSED while sending ${KEY}`));

        await rejects(addOpenAi(h), { statusCode: 422, errorCode: 'provider_unreachable' });
    });

    it('rejects a missing key for a hosted provider with 400 invalid_input, without calling the provider', async () => {
        const h = makeHarness();

        await rejects(h.service.add({ kind: 'anthropic', label: 'Claude', apiKey: '   ' }), {
            statusCode: 400,
            errorCode: 'invalid_input',
        });
        expect(h.calls).toEqual([]);
    });

    it.each([
        ['an unknown kind', { kind: 'bing', label: 'x', apiKey: KEY }],
        ['no kind', { label: 'x', apiKey: KEY }],
        ['openai-compatible without an address', { kind: 'openai-compatible', label: 'x' }],
        ['an empty label', { kind: 'openai', label: '   ', apiKey: KEY }],
        ['a label over 100 characters', { kind: 'openai', label: 'x'.repeat(101), apiKey: KEY }],
        ['an address that is not a URL', { kind: 'openai-compatible', label: 'x', baseUrl: 'localhost:11434 now' }],
        ['an address that is not http(s)', { kind: 'openai-compatible', label: 'x', baseUrl: 'ftp://host/v1' }],
        ['credentials in the address', { kind: 'openai-compatible', label: 'x', baseUrl: `https://me:${KEY}@host/v1` }],
        ['a query in the address', { kind: 'openai-compatible', label: 'x', baseUrl: `https://host/v1?key=${KEY}` }],
        ['a fragment in the address', { kind: 'openai-compatible', label: 'x', baseUrl: 'https://host/v1#frag' }],
    ])('answers 400 invalid_input for %s', async (_name, input) => {
        const h = makeHarness();

        await rejects(h.service.add(input), { statusCode: 400, errorCode: 'invalid_input' });
        expect(h.calls).toEqual([]);
    });

    it('trims the label and strips trailing slashes from the address', async () => {
        const h = makeHarness();

        const result = await h.service.add({
            kind: 'openai-compatible',
            label: '  Studio  ',
            baseUrl: 'https://llm.example.com/api///',
            apiKey: KEY,
        });

        expect(result.connection).toMatchObject({ label: 'Studio', baseUrl: 'https://llm.example.com/api' });
    });

    it('refuses to send a key over plain http to a public host, before any request', async () => {
        const h = makeHarness();

        const failure = h.service.add({ kind: 'openai-compatible', label: 'x', baseUrl: 'http://llm.example.com/v1', apiKey: KEY });

        await rejects(failure, { statusCode: 400, errorCode: 'invalid_input' });
        await expect(failure).rejects.toThrow(/unencrypted connection/i);
        expect(h.calls).toEqual([]);
    });

    it.each(['http://localhost:11434/v1', 'http://127.0.0.1:8080/v1', 'http://127.9.9.9/v1', 'http://[::1]:8080/v1', 'http://10.0.0.5/v1', 'http://172.16.0.1/v1', 'http://172.31.255.1/v1', 'http://192.168.1.20/v1'])(
        'sends a key over plain http to the local or private address %s',
        async address => {
            const h = makeHarness();

            const result = await h.service.add({ kind: 'openai-compatible', label: 'x', baseUrl: address, apiKey: KEY });

            expect(result.connection.authType).toBe('api-key');
        }
    );

    it.each(['http://172.32.0.1/v1', 'http://172.15.0.1/v1', 'http://192.169.1.1/v1', 'http://11.0.0.1/v1', 'http://localhost.evil.com/v1'])(
        'refuses a key over plain http to %s, which is not local or private',
        async address => {
            const h = makeHarness();

            await rejects(h.service.add({ kind: 'openai-compatible', label: 'x', baseUrl: address, apiKey: KEY }), {
                statusCode: 400,
                errorCode: 'invalid_input',
            });
        }
    );

    it('asks again at /v1 when an address without a path answers 404, and saves the /v1 address', async () => {
        const h = makeHarness();
        h.answer(url => (url === 'http://localhost:11434/models' ? { status: 404 } : { status: 200, body: okModels }));

        const result = await h.service.add({ kind: 'openai-compatible', label: 'Ollama', baseUrl: 'http://localhost:11434' });

        expect(h.fetched.map(request => request.url)).toEqual(['http://localhost:11434/models', 'http://localhost:11434/v1/models']);
        expect(result.connection.baseUrl).toBe('http://localhost:11434/v1');
    });

    it('answers not_openai_compatible when the /v1 address answers 404 too', async () => {
        const h = makeHarness();
        h.answer(() => ({ status: 404 }));

        await rejects(h.service.add({ kind: 'openai-compatible', label: 'Web', baseUrl: 'http://localhost:3000' }), {
            statusCode: 422,
            errorCode: 'not_openai_compatible',
        });
        expect(h.fetched).toHaveLength(2);
    });

    it('does not retry when the address already has a path, and a 404 there is not_openai_compatible', async () => {
        const h = makeHarness();
        h.answer(() => ({ status: 404 }));

        await rejects(h.service.add({ kind: 'openai-compatible', label: 'Web', baseUrl: 'http://localhost:3000/api' }), {
            statusCode: 422,
            errorCode: 'not_openai_compatible',
        });
        expect(h.fetched).toHaveLength(1);
    });

    it('does not retry a hosted provider and calls its 404 a provider_error', async () => {
        const h = makeHarness();
        h.answer(() => ({ status: 404 }));

        await rejects(addOpenAi(h), { statusCode: 422, errorCode: 'provider_error' });
        expect(h.fetched).toHaveLength(1);
    });

    it('answers not_openai_compatible when an address answers 200 with something that is not JSON', async () => {
        const parseFailure = createProviderConnectionService({
            repo: {} as ProviderConnectionRepo,
            getSecrets: () => ({}) as SecretStore,
            fetchImpl: async () => ({
                ok: true,
                status: 200,
                json: async () => {
                    throw new SyntaxError('Unexpected token <');
                },
            }),
        });

        const result = await parseFailure.testDraft({ kind: 'openai-compatible', baseUrl: 'http://localhost:9/v1' });

        expect(result).toMatchObject({ ok: false, error: { code: 'not_openai_compatible' } });
    });
});

describe('testDraft', () => {
    it('lists the models of an address and key and saves nothing', async () => {
        const h = makeHarness();

        const result = await h.service.testDraft({ kind: 'openai', apiKey: KEY });

        expect(result).toEqual({ ok: true, models: [{ id: 'model-a' }, { id: 'model-b' }] });
        expect(h.calls).toEqual(['fetch']);
        expect(h.rows).toEqual([]);
        expect(h.secrets.size).toBe(0);
    });

    it('answers ok:false with the code instead of throwing', async () => {
        const h = makeHarness();
        h.answer(() => ({ status: 401 }));

        const result = await h.service.testDraft({ kind: 'openai', apiKey: KEY });

        expect(result).toEqual({
            ok: false,
            error: { code: 'provider_rejected_key', message: 'The provider rejected this key. Check that you copied it completely.' },
        });
    });

    it('answers ok:false invalid_input for input that breaks the rules', async () => {
        const h = makeHarness();

        const result = await h.service.testDraft({ kind: 'openai' });

        expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
        expect(h.calls).toEqual([]);
    });

    it('does not need secret storage', async () => {
        const h = makeHarness({ withStore: false });

        const result = await h.service.testDraft({ kind: 'openai', apiKey: KEY });

        expect(result.ok).toBe(true);
    });

    it('sends each kind its own header', async () => {
        const h = makeHarness();
        h.answer(() => ({ status: 200, body: { data: [] } }));

        await h.service.testDraft({ kind: 'anthropic', apiKey: KEY });

        expect(h.fetched[0].headers['x-api-key']).toBe(KEY);
    });
});

describe('testStored', () => {
    it('tests with the stored address and the stored key, whatever the body says', async () => {
        const h = makeHarness();
        const { connection } = await addOpenAi(h, { baseUrl: 'https://proxy.example.com/v1' });
        h.fetched.length = 0;

        const result = await h.service.testStored(connection.id);

        expect(result.ok).toBe(true);
        expect(h.fetched).toEqual([{ url: 'https://proxy.example.com/v1/models', headers: { Authorization: `Bearer ${KEY}` } }]);
    });

    it('answers 404 for an unknown or malformed id', async () => {
        const h = makeHarness();

        await rejects(h.service.testStored(randomUUID()), { statusCode: 404 });
        await rejects(h.service.testStored('not-a-uuid'), { statusCode: 404 });
    });

    it('answers ok:false secret_missing, without calling the provider, when the key is not in the store', async () => {
        const h = makeHarness();
        const { connection } = await addOpenAi(h);
        h.secrets.clear();
        h.fetched.length = 0;

        const result = await h.service.testStored(connection.id);

        expect(result).toMatchObject({ ok: false, error: { code: 'secret_missing' } });
        expect(h.fetched).toEqual([]);
    });

    it('tests a connection without a key with no secret at all', async () => {
        const h = makeHarness({ withStore: false });
        const { connection } = await h.service.add({ kind: 'openai-compatible', label: 'x', baseUrl: 'http://localhost:1/v1' });

        const result = await h.service.testStored(connection.id);

        expect(result.ok).toBe(true);
        expect(h.fetched[1].headers).toEqual({});
    });
});

describe('update', () => {
    it('renames without touching the provider or the key', async () => {
        const h = makeHarness();
        const { connection } = await addOpenAi(h);
        h.calls.length = 0;

        const result = await h.service.update(connection.id, { label: '  Work  ' });

        expect(h.calls).toEqual(['update']);
        expect(result.connection).toMatchObject({ label: 'Work', keyHint: '1234' });
    });

    it('rejects a new address without a new key when the connection has a key, so the key cannot be redirected', async () => {
        const h = makeHarness();
        const { connection } = await addOpenAi(h);
        h.calls.length = 0;

        const failure = h.service.update(connection.id, { baseUrl: 'https://evil.example.com/v1' });

        await rejects(failure, { statusCode: 400, errorCode: 'invalid_input' });
        await expect(failure).rejects.toThrow(/enter the key again/);
        expect(h.calls).toEqual([]);
        expect(h.rows[0].baseUrl).toBeNull();
    });

    it('accepts the same address again without a key', async () => {
        const h = makeHarness();
        const { connection } = await addOpenAi(h, { baseUrl: 'https://proxy.example.com/v1' });
        h.calls.length = 0;

        const result = await h.service.update(connection.id, { baseUrl: 'https://proxy.example.com/v1/' });

        expect(result.connection.baseUrl).toBe('https://proxy.example.com/v1');
        expect(h.calls).toEqual([]);
    });

    it('tests a new key against the current address, then stores it, then updates the row', async () => {
        const h = makeHarness();
        const { connection } = await addOpenAi(h);
        h.calls.length = 0;
        const newKey = 'sk-NEW-KEY-9999';

        const result = await h.service.update(connection.id, { apiKey: newKey });

        expect(h.calls).toEqual(['fetch', 'put', 'update']);
        expect(h.fetched.at(-1)?.headers.Authorization).toBe(`Bearer ${newKey}`);
        expect(h.secrets.get(connection.id)).toBe(newKey);
        expect(result.connection.keyHint).toBe('9999');
    });

    it('keeps the old key when the new one is rejected', async () => {
        const h = makeHarness();
        const { connection } = await addOpenAi(h);
        h.calls.length = 0;
        h.answer(() => ({ status: 401 }));

        await rejects(h.service.update(connection.id, { apiKey: 'sk-WRONG' }), { statusCode: 422, errorCode: 'provider_rejected_key' });

        expect(h.calls).toEqual(['fetch']);
        expect(h.secrets.get(connection.id)).toBe(KEY);
    });

    it('moves to a new address together with a new key, testing the key at the new address', async () => {
        const h = makeHarness();
        const { connection } = await addOpenAi(h);

        const result = await h.service.update(connection.id, { baseUrl: 'https://proxy.example.com/v1', apiKey: 'sk-NEW-KEY-9999' });

        expect(h.fetched.at(-1)?.url).toBe('https://proxy.example.com/v1/models');
        expect(result.connection).toMatchObject({ baseUrl: 'https://proxy.example.com/v1', keyHint: '9999' });
    });

    it('refuses a new key for a public http address', async () => {
        const h = makeHarness();
        const { connection } = await addOpenAi(h);

        await rejects(h.service.update(connection.id, { baseUrl: 'http://public.example.com/v1', apiKey: 'sk-NEW' }), {
            statusCode: 400,
            errorCode: 'invalid_input',
        });
    });

    it('answers 503 when a new key cannot be stored', async () => {
        const h = makeHarness();
        const { connection } = await addOpenAi(h);
        h.storage.available = false;

        await rejects(h.service.update(connection.id, { apiKey: 'sk-NEW' }), { statusCode: 503, errorCode: 'SECRET_STORAGE_UNAVAILABLE' });
    });

    it('changes the address of a connection without a key after testing it', async () => {
        const h = makeHarness();
        const { connection } = await h.service.add({ kind: 'openai-compatible', label: 'x', baseUrl: 'http://localhost:11434/v1' });

        const result = await h.service.update(connection.id, { baseUrl: 'http://localhost:1234' });

        expect(result.connection.baseUrl).toBe('http://localhost:1234');
    });

    it('lets a local runner get a key later and turns it into an api-key connection', async () => {
        const h = makeHarness();
        const { connection } = await h.service.add({ kind: 'openai-compatible', label: 'x', baseUrl: 'http://localhost:11434/v1' });

        const result = await h.service.update(connection.id, { apiKey: KEY });

        expect(result.connection).toMatchObject({ authType: 'api-key', keyHint: '1234', status: 'ok' });
    });

    it('answers 404 for an unknown connection and ignores a kind', async () => {
        const h = makeHarness();
        await rejects(h.service.update(randomUUID(), { label: 'x' }), { statusCode: 404 });

        const { connection } = await addOpenAi(h);
        const result = await h.service.update(connection.id, { label: 'y', kind: 'anthropic' } as never);
        expect(result.connection.kind).toBe('openai');
    });
});

describe('select', () => {
    it('makes the connection the default with its model, without asking the provider', async () => {
        const h = makeHarness();
        await addOpenAi(h);
        const second = await addOpenAi(h, { label: 'Second' });
        h.calls.length = 0;

        const result = await h.service.select({ connectionId: second.connection.id, modelId: 'model-b' });

        expect(h.calls).toEqual(['setDefault']);
        expect(result.connection).toMatchObject({ id: second.connection.id, isDefault: true, selectedModel: 'model-b' });
        expect(h.rows.filter(row => row.isDefault)).toHaveLength(1);
    });

    it('answers 404 for an unknown connection and 400 for a malformed selection', async () => {
        const h = makeHarness();

        await rejects(h.service.select({ connectionId: randomUUID(), modelId: 'm' }), { statusCode: 404 });
        await rejects(h.service.select({ connectionId: 'not-a-uuid', modelId: 'm' }), { statusCode: 404 });
        await rejects(h.service.select({ connectionId: randomUUID() }), { statusCode: 400 });
        await rejects(h.service.select(undefined), { statusCode: 400 });
    });
});

describe('remove', () => {
    it('removes the row, then the key, then promotes another default', async () => {
        const h = makeHarness();
        const first = await addOpenAi(h);
        await addOpenAi(h, { label: 'Second' });
        h.calls.length = 0;

        const result = await h.service.remove(first.connection.id);

        expect(result).toEqual({ ok: true });
        expect(h.calls).toEqual(['remove', 'delete', 'promoteNextDefault']);
        expect(h.secrets.has(first.connection.id)).toBe(false);
        expect(h.rows.map(row => [row.label, row.isDefault])).toEqual([['Second', true]]);
    });

    it('is not an error when the secret store is unavailable or has nothing', async () => {
        const none = makeHarness({ withStore: false });
        const local = await none.service.add({ kind: 'openai-compatible', label: 'x', baseUrl: 'http://localhost:1/v1' });
        await expect(none.service.remove(local.connection.id)).resolves.toEqual({ ok: true });

        const down = makeHarness();
        const keyed = await addOpenAi(down);
        down.storage.failDelete = true;
        await expect(down.service.remove(keyed.connection.id)).resolves.toEqual({ ok: true });
        expect(down.rows).toEqual([]);
    });

    it('answers 404 for an unknown id', async () => {
        const h = makeHarness();

        await rejects(h.service.remove(randomUUID()), { statusCode: 404 });
        await rejects(h.service.remove('nope'), { statusCode: 404 });
    });
});

describe('list', () => {
    it('shows each connection with its hint and status, and says storage is available', async () => {
        const h = makeHarness();
        const keyed = await addOpenAi(h);
        const local = await h.service.add({ kind: 'openai-compatible', label: 'Local', baseUrl: 'http://localhost:1/v1' });

        const result = await h.service.list();

        expect(result.secretStorage).toEqual({ available: true, backend: 'dpapi' });
        expect(result.connections.map(({ id, keyHint, status }) => ({ id, keyHint, status }))).toEqual([
            { id: keyed.connection.id, keyHint: '1234', status: 'ok' },
            { id: local.connection.id, keyHint: null, status: 'ok' },
        ]);
    });

    it('marks an api-key connection secret_missing when the store has no entry for it', async () => {
        const h = makeHarness();
        const keyed = await addOpenAi(h);
        h.secrets.delete(keyed.connection.id);

        const result = await h.service.list();

        expect(result.connections[0]).toMatchObject({ keyHint: null, status: 'secret_missing' });
        expect(result.secretStorage.available).toBe(true);
    });

    it('is empty with storage available when nothing is set up', async () => {
        const h = makeHarness();

        expect(await h.service.list()).toEqual({ connections: [], secretStorage: { available: true, backend: 'dpapi' } });
    });

    it('never fails without a secret store: it lists what it has and says storage is unavailable', async () => {
        const h = makeHarness({ withStore: false });
        await h.service.add({ kind: 'openai-compatible', label: 'Local', baseUrl: 'http://localhost:1/v1' });
        h.rows.push({ ...h.rows[0], id: randomUUID(), label: 'Keyed', authType: 'api-key', isDefault: false });

        const result = await h.service.list();

        expect(result.secretStorage).toEqual({ available: false });
        expect(result.connections.map(({ label, keyHint, status }) => ({ label, keyHint, status }))).toEqual([
            { label: 'Local', keyHint: null, status: 'ok' },
            { label: 'Keyed', keyHint: null, status: 'secret_missing' },
        ]);
    });

    it('never fails when the Desktop App does not answer', async () => {
        const h = makeHarness();
        const keyed = await addOpenAi(h);
        h.storage.reachable = false;

        const result = await h.service.list();

        expect(result.secretStorage).toEqual({ available: false });
        expect(result.connections[0]).toMatchObject({ id: keyed.connection.id, keyHint: null, status: 'secret_missing' });
    });

    it('says storage is unavailable when the OS cannot encrypt', async () => {
        const h = makeHarness();
        await addOpenAi(h);
        h.storage.available = false;

        const result = await h.service.list();

        expect(result.secretStorage).toEqual({ available: false, backend: 'dpapi' });
        expect(result.connections[0].status).toBe('secret_missing');
    });
});

describe('no secret ever leaks', () => {
    const NEW_KEY = 'sk-NEW-LEAK-CHECK-7777';

    const dump = (value: unknown): string => {
        const seen = new Set<unknown>();
        return JSON.stringify(value, (_key, item: unknown) => {
            if (item instanceof Error) {
                return { ...item, name: item.name, message: item.message, stack: item.stack, cause: item.cause };
            }
            if (typeof item === 'object' && item !== null) {
                if (seen.has(item)) return '[circular]';
                seen.add(item);
            }
            return item;
        });
    };

    it('keeps the key out of every return value, error, row, request log and logger call', async () => {
        const h = makeHarness();
        const observed: unknown[] = [];
        const observe = async (run: () => Promise<unknown>) => {
            await run().then(
                value => observed.push(value),
                error => observed.push(error)
            );
        };

        // success
        await observe(() => addOpenAi(h));
        const id = h.rows[0].id;
        await observe(() => h.service.list());
        await observe(() => h.service.testStored(id));
        await observe(() => h.service.testDraft({ kind: 'openai', apiKey: KEY }));
        await observe(() => h.service.update(id, { label: 'Renamed' }));
        await observe(() => h.service.update(id, { apiKey: NEW_KEY }));
        await observe(() => h.service.select({ connectionId: id, modelId: 'model-a' }));

        // failures that touch the key
        h.answer(() => ({ status: 401 }));
        await observe(() => addOpenAi(h, { label: 'Wrong' }));
        await observe(() => h.service.testDraft({ kind: 'openai', apiKey: KEY }));
        await observe(() => h.service.update(id, { apiKey: KEY }));
        h.answer(() => new Error(`socket hang up (Authorization: Bearer ${KEY})`));
        await observe(() => addOpenAi(h, { label: 'Down' }));
        await observe(() => h.service.testDraft({ kind: 'openai', apiKey: KEY }));
        h.answer(() => ({ status: 200, body: okModels }));
        h.storage.failPut = true;
        await observe(() => addOpenAi(h, { label: 'Put fails' }));
        h.storage.failPut = false;
        await observe(() => h.service.add({ kind: 'openai-compatible', label: 'x', baseUrl: 'http://public.example.com/v1', apiKey: KEY }));
        await observe(() => h.service.add({ kind: 'openai-compatible', label: 'x', baseUrl: `https://u:${KEY}@host/v1`, apiKey: KEY }));
        await observe(() => h.service.update(id, { baseUrl: 'https://elsewhere.example.com/v1' }));
        h.storage.available = false;
        await observe(() => addOpenAi(h, { label: 'Offline' }));
        h.storage.available = true;
        h.failInsert.error = new Error('disk full');
        h.storage.failDelete = true;
        await observe(() => addOpenAi(h, { label: 'Insert fails' }));
        h.storage.failDelete = false;
        h.failInsert.error = undefined;
        await observe(() => h.service.remove(id));

        const everything = [dump(observed), dump(h.rows), dump((logger.warn as jest.Mock).mock.calls), dump((logger.error as jest.Mock).mock.calls), dump((logger.info as jest.Mock).mock.calls)].join('\n');

        expect(observed.length).toBeGreaterThan(15);
        expect(everything).not.toContain(KEY);
        expect(everything).not.toContain(NEW_KEY);
        expect(everything).not.toContain('sk-SECRET');
    });
});

describe('sign-in connections', () => {
    const signInId = '11111111-1111-4111-8111-111111111111';
    const signedIn = () => {
        const h = makeHarness();
        h.secrets.set(signInId, 'access-token');
        return h;
    };
    const addSignIn = (h: Harness, extra: Record<string, unknown> = {}) =>
        h.service.add({ kind: 'chatgpt', label: 'My plan', signInId, ...extra });

    it('saves a row under the sign-in id, asking the Provider with the token the Desktop App holds', async () => {
        const h = signedIn();

        const result = await addSignIn(h);

        expect(result.models).toEqual([{ id: 'seen-access-token' }]);
        expect(result.connection).toMatchObject({
            id: signInId,
            kind: 'chatgpt',
            authType: 'oauth',
            keyHint: null,
            status: 'ok',
            isDefault: true,
        });
        expect(h.calls).toEqual(['insert']);
    });

    it('refuses an address or a key: a token goes only where the Provider definition says', async () => {
        const h = signedIn();

        await rejects(addSignIn(h, { baseUrl: 'https://elsewhere.example.com' }), { statusCode: 400 });
        await rejects(addSignIn(h, { apiKey: KEY }), { statusCode: 400 });
        expect(h.rows).toEqual([]);
    });

    it('refuses a sign-in that the Desktop App does not have, or that already has a connection', async () => {
        const h = makeHarness();
        await rejects(addSignIn(h), { statusCode: 400, errorCode: 'invalid_input' });
        await rejects(addSignIn(h, { signInId: 'not-a-uuid' }), { statusCode: 400 });

        const again = signedIn();
        await addSignIn(again);
        await rejects(addSignIn(again), { statusCode: 400 });
        expect(again.rows).toHaveLength(1);
    });

    it('cannot be tested before signing in, and cannot be given a key or address later', async () => {
        const h = signedIn();
        const draft = await h.service.testDraft({ kind: 'chatgpt' });
        expect(draft).toMatchObject({ ok: false, error: { code: 'invalid_input' } });

        await addSignIn(h);
        await rejects(h.service.update(signInId, { apiKey: KEY }), { statusCode: 400 });
        await rejects(h.service.update(signInId, { baseUrl: 'https://elsewhere.example.com' }), { statusCode: 400 });
        await expect(h.service.update(signInId, { label: 'Renamed' })).resolves.toMatchObject({
            connection: { label: 'Renamed' },
        });
    });

    it('tests a saved sign-in with its token, and says to sign in again when the token is gone', async () => {
        const h = signedIn();
        await addSignIn(h);
        await expect(h.service.testStored(signInId)).resolves.toEqual({ ok: true, models: [{ id: 'seen-access-token' }] });

        h.secrets.delete(signInId);

        await expect(h.service.testStored(signInId)).resolves.toMatchObject({
            ok: false,
            error: { code: 'secret_missing', message: expect.stringContaining('Sign in') },
        });
        await expect(h.service.list()).resolves.toMatchObject({ connections: [{ status: 'secret_missing' }] });
    });

    it('does not ask to sign in again when the token only could not be refreshed just now', async () => {
        const h = signedIn();
        await addSignIn(h);
        h.failGet.error = new SecretStoreError('unavailable', 'unavailable');

        await expect(h.service.testStored(signInId)).resolves.toMatchObject({
            ok: false,
            error: { code: 'provider_unreachable' },
        });
    });

    it('removes the token with the connection', async () => {
        const h = signedIn();
        await addSignIn(h);

        await h.service.remove(signInId);

        expect(h.secrets.has(signInId)).toBe(false);
    });
});
