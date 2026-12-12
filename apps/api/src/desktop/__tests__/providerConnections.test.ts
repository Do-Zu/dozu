/* eslint-disable no-undef */
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';
import type { SecretStore } from '@/ai/secretStore';

/**
 * Settings > AI providers end to end (#79): the real routes, the real desktop database (PGlite in a temp directory),
 * an in-memory secret store in place of the Desktop App, and a small OpenAI-compatible server that checks the key it
 * is sent. The key must show up nowhere but in that Authorization header and in the secret store.
 */
jest.setTimeout(120_000);

// nanoid ships as ESM only, which Jest cannot load; the class routes import it and nothing here calls it.
jest.mock('nanoid', () => ({ nanoid: () => 'id', customAlphabet: () => () => 'id' }));

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

const KEY = 'sk-e2e-SECRET-KEY-4321';

const listen = (server: http.Server) =>
    new Promise<number>(resolve => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));

let dataDir: string;
let llm: http.Server;
let api: http.Server;
let apiPort: number;
let llmPort: number;
let seenAuthorization: Array<string | undefined>;
let vault: Map<string, string>;
let bodies: string[];

const fakeStore = (): SecretStore => ({
    status: async () => ({ available: true, backend: 'fake' }),
    get: async id => {
        const value = vault.get(id);
        if (value === undefined) throw new Error('missing');
        return { value };
    },
    put: async (id, value) => {
        vault.set(id, value);
    },
    delete: async id => {
        vault.delete(id);
    },
    describe: async () => [...vault.entries()].map(([id, value]) => ({ id, hint: value.slice(-4) })),
});

beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-connections-'));
    seenAuthorization = [];
    vault = new Map();
    bodies = [];

    // An OpenAI-compatible server: it lists one model, and only to the right key.
    llm = http.createServer((req, res) => {
        req.resume();
        seenAuthorization.push(req.headers.authorization);
        res.setHeader('content-type', 'application/json');
        if (req.url !== '/v1/models') {
            res.statusCode = 404;
            return res.end('{}');
        }
        if (req.headers.authorization !== `Bearer ${KEY}`) {
            res.statusCode = 401;
            return res.end('{"error":"bad key"}');
        }
        res.end(JSON.stringify({ object: 'list', data: [{ id: 'fake-model' }] }));
    });
    llmPort = await listen(llm);

    const { startDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await startDesktopDatabase({ DOZU_DESKTOP: '1', DOZU_DATA_DIR: dataDir }, { createJobQueue: () => new InMemoryJobQueue() });

    const store = fakeStore();
    const { setSecretStore } = await import('@/ai/secretStore');
    const { setProviderResolver, createStoredProviderResolver } = await import('@/ai');
    const { providerConnectionRepo } = await import('@/repositories/ai/providerConnection.repo');
    setSecretStore(store);
    setProviderResolver(createStoredProviderResolver({ repo: providerConnectionRepo, secrets: store }));

    const { default: router } = await import('@/routes/api.routes');
    const { handleError } = await import('@/core/error');
    const { default: successHandler } = await import('@/core/success');
    const app = express();
    app.use(express.json());
    app.use(successHandler);
    app.use('/api', router);
    app.use(handleError);
    api = http.createServer(app);
    apiPort = await listen(api);
});

afterEach(async () => {
    api.closeAllConnections();
    llm.closeAllConnections();
    await Promise.all([new Promise(r => api.close(r)), new Promise(r => llm.close(r))]);
    const { setSecretStore } = await import('@/ai/secretStore');
    setSecretStore(undefined);
    const { stopDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await stopDesktopDatabase();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

// The web wrappers add timestamp and timezone to every write.
const stamp = { timestamp: '2026-01-01T00:00:00.000Z', timezone: 'Asia/Ho_Chi_Minh' };

async function call(method: string, route: string, body?: unknown) {
    const response = await fetch(`http://127.0.0.1:${apiPort}/api${route}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(typeof body === 'object' ? { ...body, ...stamp } : body),
    });
    const text = await response.text();
    bodies.push(text);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: response.status, body: JSON.parse(text) as Record<string, any> };
}

/** Every row of every table, as text. */
async function dumpDatabase(): Promise<string> {
    const { db } = await import('@/libs/drizzleClient.lib');
    const tables = await db().execute(
        sql`select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`
    );
    const parts: string[] = [];
    for (const { table_name } of tables.rows as Array<{ table_name: string }>) {
        const rows = await db().execute(sql.raw(`select t::text as row from "${table_name}" t`));
        parts.push(...(rows.rows as Array<{ row: string }>).map(row => `${table_name}: ${row.row}`));
    }
    return parts.join('\n');
}

describe('Provider Connections over HTTP', () => {
    it('walks the whole Settings flow and never lets the key out', async () => {
        const address = `http://127.0.0.1:${llmPort}/v1`;

        // 1. nothing yet
        const empty = await call('GET', '/ai/connections');
        expect(empty.status).toBe(200);
        expect(empty.body.data).toEqual({ connections: [], secretStorage: { available: true, backend: 'fake' } });

        // 2. a test saves nothing
        const tested = await call('POST', '/ai/connections/test', { kind: 'openai-compatible', baseUrl: address, apiKey: KEY });
        expect(tested.status).toBe(200);
        expect(tested.body.data).toEqual({ ok: true, models: [{ id: 'fake-model' }] });
        expect(seenAuthorization).toEqual([`Bearer ${KEY}`]);
        expect((await call('GET', '/ai/connections')).body.data.connections).toEqual([]);
        expect(vault.size).toBe(0);

        // a wrong key is a 200 with ok:false on the test route
        const wrong = await call('POST', '/ai/connections/test', { kind: 'openai-compatible', baseUrl: address, apiKey: 'sk-wrong' });
        expect(wrong.status).toBe(200);
        expect(wrong.body.data).toMatchObject({ ok: false, error: { code: 'provider_rejected_key' } });

        // 3. add: 201, the first one is the default, unknown fields are dropped
        const added = await call('POST', '/ai/connections', {
            kind: 'openai-compatible',
            label: 'Local runner',
            baseUrl: `${address}/`,
            apiKey: KEY,
            injected: 'not a column',
        });
        expect(added.status).toBe(201);
        const { connection } = added.body.data;
        expect(connection).toEqual({
            id: expect.any(String),
            kind: 'openai-compatible',
            label: 'Local runner',
            baseUrl: address,
            authType: 'api-key',
            keyHint: '4321',
            status: 'ok',
            isDefault: true,
            selectedModel: null,
        });
        expect(added.body.data.models).toEqual([{ id: 'fake-model' }]);
        expect(vault.get(connection.id)).toBe(KEY);

        // 4. list: hint, default, not secret_missing
        const listed = await call('GET', '/ai/connections');
        expect(listed.body.data.connections).toEqual([connection]);

        // 5. choose a model
        const selected = await call('PUT', '/ai/selection', { connectionId: connection.id, modelId: 'fake-model' });
        expect(selected.status).toBe(200);
        expect(selected.body.data.connection).toMatchObject({ id: connection.id, isDefault: true, selectedModel: 'fake-model' });
        expect((await call('PUT', '/ai/selection', { connectionId: '11111111-1111-4111-8111-111111111111', modelId: 'm' })).status).toBe(404);

        // 6. the model shows in GET /ai/models, listed with the stored key
        const models = await call('GET', '/ai/models');
        expect(models.status).toBe(200);
        expect(models.body.data.connections).toEqual([
            { connectionId: connection.id, label: 'Local runner', kind: 'openai-compatible', models: [{ id: 'fake-model' }] },
        ]);

        // 7. patch: a rename, a refused redirect, a stored-key test
        const renamed = await call('PATCH', `/ai/connections/${connection.id}`, { label: 'Renamed' });
        expect(renamed.status).toBe(200);
        expect(renamed.body.data.connection).toMatchObject({ label: 'Renamed', keyHint: '4321', selectedModel: 'fake-model' });

        const redirect = await call('PATCH', `/ai/connections/${connection.id}`, { baseUrl: 'https://elsewhere.example.com/v1' });
        expect(redirect.status).toBe(400);
        expect(vault.get(connection.id)).toBe(KEY);

        const retested = await call('POST', `/ai/connections/${connection.id}/test`, {});
        expect(retested.status).toBe(200);
        expect(retested.body.data).toEqual({ ok: true, models: [{ id: 'fake-model' }] });

        // adding with a wrong key fails with 422 and a code, and writes nothing
        const rejected = await call('POST', '/ai/connections', { kind: 'openai-compatible', label: 'Bad', baseUrl: address, apiKey: 'sk-wrong' });
        expect(rejected.status).toBe(422);
        expect(rejected.body).toMatchObject({ code: 422, errorCode: 'provider_rejected_key' });
        expect(rejected.body.message).toContain('rejected this key');
        expect(vault.size).toBe(1);

        // the key is in no table, and the injected field was never stored
        const dump = await dumpDatabase();
        expect(dump).toContain('Renamed');
        expect(dump).not.toContain(KEY);
        expect(dump).not.toContain('not a column');
        expect(dump).not.toContain('sk-wrong');

        // 8. delete
        const removed = await call('DELETE', `/ai/connections/${connection.id}`);
        expect(removed.status).toBe(200);
        expect(removed.body.data).toEqual({ ok: true });
        expect(vault.size).toBe(0);
        expect((await call('DELETE', `/ai/connections/${connection.id}`)).status).toBe(404);

        // 9. empty again
        const after = await call('GET', '/ai/connections');
        expect(after.body.data.connections).toEqual([]);

        // the key appeared in no response body
        expect(bodies.length).toBeGreaterThan(10);
        for (const body of bodies) expect(body).not.toContain(KEY);
        expect(bodies.join('\n')).not.toContain('sk-wrong');
    });

    it('promotes another connection to default when the default is removed', async () => {
        const address = `http://127.0.0.1:${llmPort}/v1`;
        const first = await call('POST', '/ai/connections', { kind: 'openai-compatible', label: 'One', baseUrl: address, apiKey: KEY });
        const second = await call('POST', '/ai/connections', { kind: 'openai-compatible', label: 'Two', baseUrl: address, apiKey: KEY });
        expect(second.body.data.connection.isDefault).toBe(false);

        await call('DELETE', `/ai/connections/${first.body.data.connection.id}`);

        const listed = await call('GET', '/ai/connections');
        expect(listed.body.data.connections).toMatchObject([{ label: 'Two', isDefault: true }]);
    });

    it('marks a connection secret_missing when its key is not in the store', async () => {
        const address = `http://127.0.0.1:${llmPort}/v1`;
        const added = await call('POST', '/ai/connections', { kind: 'openai-compatible', label: 'One', baseUrl: address, apiKey: KEY });
        vault.clear();

        const listed = await call('GET', '/ai/connections');

        expect(listed.body.data.connections[0]).toMatchObject({ id: added.body.data.connection.id, keyHint: null, status: 'secret_missing' });
    });

    it('answers 400 for an unusable body, and 404 for an id that is not one', async () => {
        const bad = await call('POST', '/ai/connections', { kind: 'openai', label: 'No key' });
        expect(bad.status).toBe(400);
        expect(bad.body).toMatchObject({ errorCode: 'invalid_input' });

        const unknown = await call('POST', '/ai/connections/not-an-id/test', {});
        expect(unknown.status).toBe(404);
    });
});
