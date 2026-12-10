import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';

/**
 * ADR 0001: every feature is unlocked. The desktop database has no plan, subscription or usage tables, so a
 * route that still looked one up would fail. These tests run the real API router on the real desktop database
 * and use the two routes that used to be gated.
 */
jest.setTimeout(120_000);

// nanoid ships as ESM only, which Jest cannot load; the class routes import it and nothing here calls it.
jest.mock('nanoid', () => ({ nanoid: () => 'id', customAlphabet: () => () => 'id' }));

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

const listen = (server: http.Server) =>
    new Promise<number>(resolve => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));

let dataDir: string;
let llm: http.Server;
let api: http.Server;
let apiPort: number;

beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-nogating-'));

    // An OpenAI-compatible server that answers every completion with one flashcard.
    llm = http.createServer((req, res) => {
        req.resume();
        res.setHeader('content-type', 'application/json');
        res.end(
            JSON.stringify({
                id: 'x',
                object: 'chat.completion',
                choices: [
                    {
                        index: 0,
                        finish_reason: 'stop',
                        message: { role: 'assistant', content: '[{"q":"What is X?","a":"Y","type":"term"}]' },
                    },
                ],
            })
        );
    });
    const llmPort = await listen(llm);

    const { setProviderResolver, createStaticProviderResolver } = await import('@/ai');
    setProviderResolver(
        createStaticProviderResolver(
            { id: 'fake', kind: 'openai-compatible', baseUrl: `http://127.0.0.1:${llmPort}/v1`, apiKey: 'k', structured: 'json' },
            'fake-model'
        )
    );

    const { startDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await startDesktopDatabase({ DOZU_DESKTOP: '1', DOZU_DATA_DIR: dataDir }, { createJobQueue: () => new InMemoryJobQueue() });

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
    const { stopDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await stopDesktopDatabase();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

const post = (route: string, body: unknown) =>
    fetch(`http://127.0.0.1:${apiPort}/api${route}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    });

describe('the desktop database has no plan tables', () => {
    it('really has none, so a plan lookup could not succeed', async () => {
        const { db } = await import('@/libs/drizzleClient.lib');
        const result = await db().execute(
            sql`select table_name from information_schema.tables where table_schema = 'public' and table_name in ('plans', 'features', 'plan_features', 'user_subscriptions', 'user_feature_usage', 'transactions')`
        );

        expect(result.rows).toEqual([]);
    });
});

describe('gated routes work without plans', () => {
    it('POST /topics creates a topic for the Learner', async () => {
        const response = await post('/topics', { name: 'Spanish', description: 'Verbs' });

        const body = (await response.json()) as { data: { topicId: number; name: string } };
        if (response.status !== 201) throw new Error(JSON.stringify(body));
        const { data } = body;
        expect(data).toMatchObject({ name: 'Spanish' });

        const { db } = await import('@/libs/drizzleClient.lib');
        const rows = await db().execute(sql`select user_id, name from topics where topic_id = ${data.topicId}`);
        expect(rows.rows).toEqual([{ user_id: 1, name: 'Spanish' }]);
    });

    it('POST /generate/v3/text/llm accepts a generation and runs it to the end', async () => {
        const response = await post('/generate/v3/text/llm', {
            content: 'Photosynthesis turns light into sugar.',
            type: 'flashcard',
        });

        expect(response.status).toBe(202);
        const { data } = (await response.json()) as { data: { jobId: string } };
        expect(data.jobId).toEqual(expect.any(String));

        const deadline = Date.now() + 60_000;
        let status = '';
        while (Date.now() < deadline) {
            const check = await post('/generate/v3/text/llm/status', { jobId: data.jobId, type: 'flashcard' });
            status = ((await check.json()) as { data: { status: string } }).data.status;
            if (status === 'completed' || status === 'error') break;
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        expect(status).toBe('completed');
    });
});
