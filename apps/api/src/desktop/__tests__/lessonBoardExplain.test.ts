/**
 * The explanation of a passage over real HTTP on the Desktop App's database (the trial that learners do not see): routes, the
 * lesson check, controller, service, the AI SDK's OpenAI-compatible provider and a fake runner on localhost that streams
 * made-up replies. No real provider is ever called, and nothing of an explanation is stored.
 */
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { sql } from 'drizzle-orm';
import { createEmptyProviderResolver, createStaticProviderResolver, setProviderResolver } from '@/ai';
import { handleError } from '@/core/error';
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';
import { caseEn, fakeReply } from '@/services/whiteboard/explain/__tests__/helpers';

jest.setTimeout(120_000);

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

let dataDir: string;
let runner: http.Server;
let app: http.Server;
let appUrl: string;
let runnerPort: number;

/** What the runner was asked (the whole body of each request), and what it streams. */
let bodies: Array<Record<string, unknown>>;
let streamChunks: string[][];
let failWith: number | undefined;
let streamHold: boolean;
let runnerClosed: number;

const listen = (server: http.Server) => new Promise<number>(resolve => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));

beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-explain-'));
    const { startDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await startDesktopDatabase({ DOZU_DESKTOP: '1', DOZU_DATA_DIR: dataDir }, { createJobQueue: () => new InMemoryJobQueue() });

    runner = http.createServer((req, res) => {
        let raw = '';
        req.on('data', part => (raw += part));
        req.on('end', () => {
            bodies.push(JSON.parse(raw));
            res.on('close', () => {
                if (!res.writableFinished) runnerClosed++;
            });
            if (failWith) {
                res.writeHead(failWith, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ error: { message: `fake ${failWith}` } }));
                return;
            }
            const piece = (content: string, finish: string | null = null) =>
                `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 1, model: 'fake-model', choices: [{ index: 0, delta: content ? { role: 'assistant', content } : {}, finish_reason: finish }] })}\n\n`;
            res.writeHead(200, { 'content-type': 'text/event-stream' });
            const chunks = streamChunks[Math.min(bodies.length - 1, streamChunks.length - 1)];
            chunks.forEach(part => res.write(piece(part)));
            if (streamHold) return;
            res.write(piece('', 'stop'));
            res.end('data: [DONE]\n\n');
        });
    });
    runnerPort = await listen(runner);

    const { default: topicRoutes } = await import('@/routes/topic/topic.routes');
    const api = express();
    api.use(express.json({ limit: '10mb' }));
    api.use('/api/topics', topicRoutes);
    api.use(handleError);
    app = http.createServer(api);
    appUrl = `http://127.0.0.1:${await listen(app)}/api/topics`;
});

const connect = () =>
    setProviderResolver(createStaticProviderResolver({ id: 'local', kind: 'openai-compatible', baseUrl: `http://127.0.0.1:${runnerPort}/v1` }, 'fake-model'));

/** A reply in pieces of 40 characters, as a provider streams it. */
const pieces = (text: string): string[] => text.match(/[\s\S]{1,40}/g) ?? [];

const good = fakeReply(caseEn(), { plan: true, from: 0, breakStep2: false });

beforeEach(() => {
    bodies = [];
    streamChunks = [pieces(good)];
    failWith = undefined;
    streamHold = false;
    runnerClosed = 0;
    connect();
});

afterAll(async () => {
    runner.closeAllConnections();
    app.closeAllConnections();
    await Promise.all([new Promise(r => runner.close(r)), new Promise(r => app.close(r))]);
    const { stopDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await stopDesktopDatabase();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

const database = async () => (await import('@/libs/drizzleClient.lib')).db();

const segments = [
    { startTime: 65, endTime: 80, text: 'a tank holds water and a pipe leads from the tank to a tap' },
    { startTime: 80, endTime: 98, text: 'when you open the tap the water runs down the pipe because the tank is higher than the tap' },
    { startTime: 98, endTime: 120, text: 'if the tank is lower than the tap the water cannot run out by itself' },
];

async function createLesson(): Promise<number> {
    const db = await database();
    const created = await db.execute(sql`insert into topics (user_id, name) values (1, 'Why water runs from a tank') returning topic_id`);
    const topicId = (created.rows[0] as { topic_id: number }).topic_id;
    await db.execute(sql`
        insert into input_set (user_id, topic_id, title, content_type, metadata)
        values (1, ${topicId}, 'video', 'youtube', ${JSON.stringify({ content: segments })}::jsonb)`);
    return topicId;
}

const explain = (topicId: number | string, extra: Record<string, unknown> = {}, signal?: AbortSignal) =>
    fetch(`${appUrl}/${topicId}/board/explanations/stream`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ passage: { kind: 'video', start: 60, end: 100 }, kind: 'why', language: 'en', ...extra }),
        signal,
    });

/** The packets of the stream, as the browser reads them. */
async function packetsOf(response: Response) {
    const raw = await response.text();
    return raw.split('\n\n').filter(Boolean).map(line => JSON.parse(line.replace(/^data: /, '')) as Record<string, unknown>);
}

async function waitFor(done: () => boolean, ms = 5000) {
    const until = Date.now() + ms;
    while (!done() && Date.now() < until) await new Promise(r => setTimeout(r, 25));
}

describe('explaining a passage over HTTP', () => {
    it('streams the plan, each step and that it is complete, with one request for the steps that stops at the last step, and then one for the questions', async () => {
        const topicId = await createLesson();

        const response = await explain(topicId, { confusion: 'I do not see why the height matters.' });
        const packets = await packetsOf(response);

        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toContain('text/event-stream');
        expect(packets.map(packet => packet.event ?? packet.status)).toEqual(['connected', 'plan', 'step', 'step', 'step', 'completed']);
        expect(packets[1]).toMatchObject({ title: 'The two ideas', steps: ['The first idea', 'How they work together', 'Seeing it in a real case'] });
        expect(packets[2]).toMatchObject({ index: 0, step: { name: 'The first idea' } });
        expect(packets.at(-1)).toEqual({ status: 'completed', outcome: 'complete', steps: 3 });
        // the second reply of the runner is not a question, and nothing of that reaches the page
        expect(bodies).toHaveLength(2);
        const asked = JSON.stringify(bodies[0].messages);
        expect(asked).toContain('Kind of difficulty: Why it works');
        expect(asked).toContain('[01:05] a tank holds water');
        expect(asked).toContain('I do not see why the height matters.');
    });

    it('sends the question of a step after the end, on the same connection, and asks for none when the learner turned them off', async () => {
        const topicId = await createLesson();
        const question = { ask: 'A new case needs the one that is reached last. Which one is it?', answer: 'a2', why: 'The signal goes there from the other one.', help: { step: 1, sentence: 1 } };
        streamChunks = [pieces(good), pieces(JSON.stringify({ type: 'question', step: 2, ...question }) + '\n')];

        const packets = await packetsOf(await explain(topicId));

        expect(packets.map(packet => packet.event ?? packet.status)).toEqual(['connected', 'plan', 'step', 'step', 'step', 'completed', 'question']);
        expect(packets.at(-1)).toEqual({ status: 'connected', event: 'question', index: 1, question });
        expect(bodies).toHaveLength(2);

        bodies = [];
        const without = await packetsOf(await explain(topicId, { questions: false }));
        expect(without.at(-1)).toMatchObject({ status: 'completed' });
        expect(bodies).toHaveLength(1);
    });

    it('sends no reasoning option to a provider that was not told it takes one', async () => {
        const topicId = await createLesson();

        await packetsOf(await explain(topicId));

        expect(JSON.stringify(bodies[0])).not.toMatch(/reasoning/i);
    });

    it('stores nothing: no table of the database changes, and the lesson has no board afterwards', async () => {
        const topicId = await createLesson();
        const db = await database();
        /** The rows of every table, as text, so that any change to any of them shows. */
        const everything = async () => {
            const names = (await db.execute(sql`select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`)).rows as Array<{ table_name: string }>;
            const state: Record<string, string> = {};
            for (const { table_name: name } of names) state[name] = JSON.stringify((await db.execute(sql.raw(`select * from "${name}"`))).rows);
            return state;
        };
        const before = await everything();
        expect(Object.keys(before)).toContain('lesson_boards');

        await packetsOf(await explain(topicId));

        expect(await everything()).toEqual(before);
    });

    it('stops the request to the provider when the connection closes in the middle', async () => {
        const topicId = await createLesson();
        streamHold = true;
        streamChunks = [pieces(good.split('\n').slice(0, 2).join('\n') + '\n')];
        const stop = new AbortController();

        const pending = explain(topicId, {}, stop.signal).then(response => response.text()).catch(error => error);
        await waitFor(() => bodies.length === 1);
        await new Promise(r => setTimeout(r, 400));
        stop.abort();
        await pending;
        await waitFor(() => runnerClosed >= 1);

        expect(runnerClosed).toBeGreaterThanOrEqual(1);
        expect(bodies).toHaveLength(1);
    });

    it('says no provider, and why the provider failed, in the codes a board gives, before any step', async () => {
        const topicId = await createLesson();
        setProviderResolver(createEmptyProviderResolver());
        const none = await explain(topicId);
        expect(none.status).toBeGreaterThanOrEqual(400);
        expect(await none.json()).toMatchObject({ errorCode: 'no_provider' });

        connect();
        failWith = 429;
        const over = await explain(topicId);
        expect(over.status).toBe(429);
        expect(await over.json()).toMatchObject({ errorCode: 'usage_limit' });
    });

    it('keeps the steps already sent and then says so when the explanation cannot be finished', async () => {
        const topicId = await createLesson();
        // the reply stops after the first step, and the redo does the same
        streamChunks = [pieces(good.split('\n').slice(0, 2).join('\n') + '\n')];

        const packets = await packetsOf(await explain(topicId));

        expect(packets.map(packet => packet.event ?? packet.status)).toEqual(['connected', 'plan', 'step', 'error']);
        expect(packets.at(-1)).toMatchObject({ status: 'error', code: 'invalid_output' });
        expect(bodies).toHaveLength(2);
    });

    it('says that words are better than a board when the plan says so', async () => {
        const topicId = await createLesson();
        streamChunks = [pieces(JSON.stringify({ type: 'plan', title: 'What the word means', steps: [], better: 'words' }))];

        const packets = await packetsOf(await explain(topicId));

        expect(packets.map(packet => packet.event ?? packet.status)).toEqual(['connected', 'plan', 'completed']);
        expect(packets.at(-1)).toMatchObject({ status: 'completed', outcome: 'words' });
    });

    it('refuses a term, a passage that is not in the lesson, a lesson that does not exist, and an id that is not a number, with no request to the provider', async () => {
        const topicId = await createLesson();

        expect((await explain(topicId, { kind: 'term' })).status).toBe(400);
        expect((await explain(topicId, { passage: { kind: 'video', start: 500, end: 600 } })).status).toBe(400);
        expect((await explain(topicId, { passage: { kind: 'pdf', page: 1 } })).status).toBe(400);
        expect((await explain(topicId + 1000)).status).toBe(404);
        expect((await explain('abc')).status).toBeGreaterThanOrEqual(400);
        expect(bodies).toHaveLength(0);
    });
});
