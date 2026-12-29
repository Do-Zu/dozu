/**
 * The whiteboard of a lesson over real HTTP on the Desktop App's database: routes, the lesson check, controller,
 * service, repository, the migration's table, the AI SDK's OpenAI-compatible provider, and a fake runner on localhost
 * that answers with made-up replies. No real provider is ever called.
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

/** What the runner was asked, and what it answers: the replies in order, the last one repeating. */
let prompts: string[];
let replies: string[];
let failWith: number | undefined;
let hang: boolean;
let runnerClosed: number;
/** What the runner streams for a question: one chunk each. With `streamHold` it then waits for the connection to close. */
let streamChunks: string[];
let streamHold: boolean;

const textOf = (content: unknown): string =>
    typeof content === 'string' ? content : (content as Array<{ text?: string }>).map(part => part.text ?? '').join('');

const listen = (server: http.Server) =>
    new Promise<number>(resolve => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));

beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-board-'));
    const { startDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await startDesktopDatabase({ DOZU_DESKTOP: '1', DOZU_DATA_DIR: dataDir }, { createJobQueue: () => new InMemoryJobQueue() });

    runner = http.createServer((req, res) => {
        let raw = '';
        req.on('data', part => (raw += part));
        req.on('end', () => {
            const body = JSON.parse(raw) as { messages: Array<{ role: string; content: unknown }> };
            prompts.push(body.messages.filter(m => m.role === 'user').map(m => textOf(m.content)).join('\n'));
            res.on('close', () => {
                if (!res.writableFinished) runnerClosed++;
            });
            if (hang) return;
            if (JSON.parse(raw).stream === true) {
                if (failWith) {
                    res.writeHead(failWith, { 'content-type': 'application/json' });
                    res.end(JSON.stringify({ error: { message: `fake ${failWith}` } }));
                    return;
                }
                const piece = (content: string, finish: string | null = null) =>
                    `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 1, model: 'fake-model', choices: [{ index: 0, delta: content ? { role: 'assistant', content } : {}, finish_reason: finish }] })}\n\n`;
                res.writeHead(200, { 'content-type': 'text/event-stream' });
                streamChunks.forEach(part => res.write(piece(part)));
                if (streamHold) return;
                res.write(piece('', 'stop'));
                res.end('data: [DONE]\n\n');
                return;
            }
            if (failWith) {
                res.writeHead(failWith, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ error: { message: `fake ${failWith}` } }));
                return;
            }
            const content = replies[Math.min(prompts.length - 1, replies.length - 1)];
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(
                JSON.stringify({
                    id: 'r',
                    object: 'chat.completion',
                    created: 1,
                    model: 'fake-model',
                    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
                })
            );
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

beforeEach(() => {
    prompts = [];
    replies = [JSON.stringify(boardReply())];
    failWith = undefined;
    hang = false;
    runnerClosed = 0;
    streamChunks = ['The Driver first needs resources [#dri', 'ver] [12:2', '4]. [general] Clusters are groups of machines.'];
    streamHold = false;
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
    { startTime: 730, endTime: 744, text: 'The driver talks to the cluster manager and asks for resources.' },
    { startTime: 744, endTime: 769, text: 'The cluster manager launches executors on the worker nodes.' },
    { startTime: 769, endTime: 782, text: 'The driver turns your code into stages.' },
    { startTime: 782, endTime: 800, text: 'The tasks go out to the executors.' },
];

/** A lesson (topic) with its resource, as creating it from a YouTube video leaves it. */
async function createLesson(): Promise<number> {
    const db = await database();
    const created = await db.execute(sql`insert into topics (user_id, name) values (1, 'Apache Spark basics') returning topic_id`);
    const topicId = (created.rows[0] as { topic_id: number }).topic_id;
    await db.execute(sql`
        insert into input_set (user_id, topic_id, title, content_type, metadata)
        values (1, ${topicId}, 'video', 'youtube', ${JSON.stringify({ content: segments })}::jsonb)`);
    return topicId;
}

function boardReply(over: Record<string, unknown> = {}) {
    return {
        shape: 'map',
        question: 'The Driver asks for resources. What does the Cluster Manager do next?',
        parts: [
            { id: 'driver', title: 'Driver', note: 'asks', source: 'lesson', at: '12:10', quote: 'talks to the cluster manager and asks for resources' },
            { id: 'slot', title: '?', note: '', source: 'lesson', at: '12:24', quote: 'launches executors on the worker nodes' },
            { id: 'tasks', title: 'Tasks', note: 'go out', source: 'lesson', at: '13:02', quote: 'The tasks go out to the executors' },
        ],
        links: [
            { from: 'driver', to: 'slot', label: 'then' },
            { from: 'slot', to: 'tasks', label: 'next' },
        ],
        slotPartId: 'slot',
        answerIdea: ['The cluster manager starts executors on the worker nodes'],
        answerTitle: 'Launches executors',
        explain: { question: 'q', keyPoints: ['a', 'b'], modelAnswer: 'm' },
        card: { front: 'f', back: 'b' },
        better: 'board',
        needsScreen: false,
        ...over,
    };
}

const send = (topicId: number | string, method: string, route: string, body?: unknown, signal?: AbortSignal) =>
    fetch(`${appUrl}/${topicId}/board${route}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined || method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify(body),
        signal,
    });

const make = (topicId: number, extra: Record<string, unknown> = {}, signal?: AbortSignal) =>
    send(topicId, 'POST', '', { passage: { kind: 'video', start: 730, end: 782 }, kind: 'fits', language: 'en', ...extra }, signal);

const overview = async (topicId: number) => (await (await send(topicId, 'GET', '')).json()).data;

describe('the board of a lesson', () => {
    it('starts with no board, and says it can make one', async () => {
        const topicId = await createLesson();

        await expect(overview(topicId)).resolves.toEqual({ available: true, sourceKind: 'video', providerReady: true, board: null });
    });

    it('makes a board with one request to the provider and never sends the page the hidden answer', async () => {
        const topicId = await createLesson();

        const response = await make(topicId, { confusion: 'I mix up the driver and the manager' });
        const text = await response.text();

        expect(response.status).toBe(200);
        expect(prompts).toHaveLength(1);
        expect(prompts[0]).toContain('[12:24] The cluster manager launches executors on the worker nodes.');
        expect(prompts[0]).toContain('I mix up the driver and the manager');
        for (const secret of ['Launches executors', 'starts executors', 'launches executors on the worker']) expect(text).not.toContain(secret);
        expect(JSON.parse(text).data).toMatchObject({ outcome: 'board', board: { view: { slotPartId: 'slot' }, answer: null } });
        expect((await overview(topicId)).board).toMatchObject({ kind: 'fits', confusion: 'I mix up the driver and the manager' });
    });

    it('keeps the learner’s items and typed answer, and gives them back', async () => {
        const topicId = await createLesson();
        await make(topicId);
        const learnerItems = { format: 1, items: [{ id: 'a', kind: 'text', color: 'blue', x: 1, y: 2, text: 'where do these run??' }], moved: { driver: { x: 9, y: 8 } } };

        const saved = await send(topicId, 'PATCH', '', { learnerItems, draft: 'it starts the' });

        expect(saved.status).toBe(200);
        expect((await overview(topicId)).board).toMatchObject({ learnerItems, draft: 'it starts the' });
    });

    it('refuses a save that does not fit the board, and keeps what was saved', async () => {
        const topicId = await createLesson();
        await make(topicId);
        const good = { format: 1, items: [], moved: {} };
        await send(topicId, 'PATCH', '', { learnerItems: good });

        for (const body of [
            { learnerItems: { format: 1, items: [], moved: { nowhere: { x: 1, y: 1 } } } },
            { learnerItems: { format: 1, items: [{ id: 'a', kind: 'text', color: 'red', x: 1, y: 1, text: '' }], moved: {} } },
            { learnerItems: { format: 1, items: Array.from({ length: 201 }, (_, i) => ({ id: `i${i}`, kind: 'rect', color: 'ink', x: 0, y: 0, w: 1, h: 1 })), moved: {} } },
            { draft: 'x'.repeat(4001) },
        ]) {
            expect((await send(topicId, 'PATCH', '', body)).status).toBe(400);
        }
        expect((await overview(topicId)).board.learnerItems).toEqual(good);
    });

    it('checks a typed answer, fills the box when it is right, and shows the answer on request', async () => {
        const topicId = await createLesson();
        await make(topicId);
        replies = [JSON.stringify({ verdict: 'partly', reply: 'The Driver does ask first [12:10]. What happens once the manager has the request?' }), JSON.stringify({ verdict: 'right', reply: 'Yes, it launches them [12:24].' })];
        prompts = [];

        const first = await (await send(topicId, 'POST', '/answers', { answer: 'it gives out resources' })).json();
        const second = await (await send(topicId, 'POST', '/answers', { answer: 'it starts the executors' })).json();

        expect(first.data).toEqual({ verdict: 'partly', reply: 'The Driver does ask first [12:10]. What happens once the manager has the request?', tries: 1, answer: null });
        expect(second.data).toMatchObject({ verdict: 'right', tries: 2, answer: { title: 'Launches executors', at: '12:24' } });
        expect(prompts[1]).toContain('Earlier answers that were not right:\n- "it gives out resources"');
        expect((await overview(topicId)).board).toMatchObject({ answers: [{ verdict: 'partly' }, { verdict: 'right' }], answer: { title: 'Launches executors' } });
    });

    it('shows the answer without a request to the provider, and marks the board shown', async () => {
        const topicId = await createLesson();
        await make(topicId);
        prompts = [];

        const shown = await (await send(topicId, 'POST', '/reveal')).json();

        expect(shown.data.answer).toMatchObject({ title: 'Launches executors', idea: ['The cluster manager starts executors on the worker nodes'], at: '12:24' });
        expect(prompts).toHaveLength(0);
        expect((await overview(topicId)).board).toMatchObject({ shown: true });
    });

    it('answers "a term" in the lesson chat: no board and no request', async () => {
        const topicId = await createLesson();

        const outcome = await (await make(topicId, { kind: 'term' })).json();

        expect(outcome.data).toEqual({ outcome: 'chat', reason: 'term' });
        expect(prompts).toHaveLength(0);
    });

    it('answers in the lesson chat after two boards that fail the checks, and keeps the earlier board', async () => {
        const topicId = await createLesson();
        await make(topicId);
        replies = [JSON.stringify(boardReply({ question: 'It launches executors on the worker nodes?' }))];
        prompts = [];

        const outcome = await (await make(topicId, { replace: true })).json();

        expect(outcome.data).toEqual({ outcome: 'chat', reason: 'failed_checks' });
        expect(prompts).toHaveLength(2);
        expect(prompts[1]).toContain('gives the answer away');
        expect((await overview(topicId)).board).not.toBeNull();
    });

    it('asks before replacing an unfinished board (F8)', async () => {
        const topicId = await createLesson();
        await make(topicId);

        const refused = await make(topicId);
        expect(refused.status).toBe(409);
        expect(await refused.json()).toMatchObject({ errorCode: 'board_exists' });

        expect((await make(topicId, { replace: true })).status).toBe(200);
    });

    it('stops the request to the provider when the learner cancels', async () => {
        const topicId = await createLesson();
        hang = true;
        const stop = new AbortController();

        const pending = make(topicId, {}, stop.signal).catch(error => error);
        await waitFor(() => prompts.length === 1);
        stop.abort();
        await pending;
        await waitFor(() => runnerClosed === 1);

        expect(runnerClosed).toBe(1);
        expect((await overview(topicId)).board).toBeNull();
    });

    it('says why the provider failed, and saves nothing', async () => {
        const topicId = await createLesson();
        failWith = 429;

        const response = await make(topicId);

        expect(response.status).toBe(429);
        expect(await response.json()).toMatchObject({ errorCode: 'usage_limit' });
        expect((await overview(topicId)).board).toBeNull();
    });

    it('says there is no provider, before and while making a board', async () => {
        const topicId = await createLesson();
        setProviderResolver(createEmptyProviderResolver());

        expect((await overview(topicId)).providerReady).toBe(false);
        const response = await make(topicId);
        expect(await response.json()).toMatchObject({ errorCode: 'no_provider' });
    });

    it('refuses a passage over 1,000 words, and a lesson that is not a video or a PDF with text', async () => {
        const db = await database();
        const created = await db.execute(sql`insert into topics (user_id, name) values (1, 'Notes') returning topic_id`);
        const topicId = (created.rows[0] as { topic_id: number }).topic_id;

        expect((await make(topicId)).status).toBe(400);
        expect(await overview(topicId)).toMatchObject({ available: false, sourceKind: null });

        const long = await createLesson();
        const wordy = [{ startTime: 1, endTime: 2, text: Array.from({ length: 1001 }, (_, i) => `w${i}`).join(' ') }];
        await db.execute(sql`update input_set set metadata = ${JSON.stringify({ content: wordy })}::jsonb where topic_id = ${long}`);
        const tooLong = await make(long, { passage: { kind: 'video', start: 0, end: 5 } });
        expect(tooLong.status).toBe(422);
        expect(await tooLong.json()).toMatchObject({ errorCode: 'passage_too_long' });
        expect(prompts).toHaveLength(0);
    });

    it('refuses a lesson that does not exist, one that belongs to someone else, and an id that is not a number', async () => {
        const db = await database();
        await db.execute(sql`insert into users (user_id, email, username) values (2, 'other@example.test', 'other') on conflict do nothing`);
        const other = await db.execute(sql`insert into topics (user_id, name) values (2, 'Not yours') returning topic_id`);
        const foreign = (other.rows[0] as { topic_id: number }).topic_id;
        await db.execute(sql`
            insert into input_set (user_id, topic_id, title, content_type, metadata)
            values (2, ${foreign}, 'video', 'youtube', ${JSON.stringify({ content: segments })}::jsonb)`);

        for (const route of [['GET', ''], ['POST', ''], ['PATCH', ''], ['POST', '/answers'], ['POST', '/reveal'], ['DELETE', '']] as const) {
            expect([403, 404]).toContain((await send(foreign, route[0], route[1], {})).status);
            expect((await send(987654, route[0], route[1], {})).status).toBe(404);
            // the shared id check answers a plain error here, as it does for the chat: refused all the same
            expect((await send('abc', route[0], route[1], {})).status).toBeGreaterThanOrEqual(400);
        }
        expect(prompts).toHaveLength(0);
        const count = await db.execute(sql`select count(*)::int as n from lesson_boards where topic_id = ${foreign}`);
        expect((count.rows[0] as { n: number }).n).toBe(0);
    });

    it('is deleted on request, and with the lesson', async () => {
        const topicId = await createLesson();
        await make(topicId);
        expect((await send(topicId, 'DELETE', '')).status).toBe(200);
        expect((await overview(topicId)).board).toBeNull();

        await make(topicId);
        const db = await database();
        await db.execute(sql`delete from topics where topic_id = ${topicId}`);
        const left = await db.execute(sql`select count(*)::int as n from lesson_boards where topic_id = ${topicId}`);
        expect((left.rows[0] as { n: number }).n).toBe(0);
    });

    it('discards a board stored in a format it does not write, never guessing at it', async () => {
        const topicId = await createLesson();
        await make(topicId);
        const db = await database();
        await db.execute(sql`update lesson_boards set format = 99 where topic_id = ${topicId}`);

        expect((await overview(topicId)).board).toBeNull();
        const left = await db.execute(sql`select count(*)::int as n from lesson_boards where topic_id = ${topicId}`);
        expect((left.rows[0] as { n: number }).n).toBe(0);
    });
});

/** The packets of a streamed answer, as the browser reads them. */
async function questionPackets(topicId: number, body: Record<string, unknown>, signal?: AbortSignal) {
    const response = await send(topicId, 'POST', '/questions/stream', body, signal);
    const raw = await response.text();
    return { status: response.status, raw, packets: raw.split('\n\n').filter(Boolean).map(line => JSON.parse(line.replace(/^data: /, ''))) };
}

describe('questions and objections over HTTP', () => {
    it('streams an answer with whole marks and lit parts, saves it with the board, and never sends the hidden answer', async () => {
        const topicId = await createLesson();
        await make(topicId);

        const { status, raw, packets } = await questionPackets(topicId, { id: 'q1', question: 'Why does the driver ask?', facts: { circled: ['driver'] } });

        expect(status).toBe(200);
        expect(packets[0]).toEqual({ status: 'connected' });
        const text = packets.map(packet => (typeof packet.data === 'string' ? packet.data : '')).join('');
        expect(text).toBe('The Driver first needs resources [12:24]. [general] Clusters are groups of machines.');
        expect(packets.filter(packet => packet.event === 'light')).toEqual([{ status: 'connected', event: 'light', partId: 'driver' }]);
        expect(packets.at(-1)).toMatchObject({ status: 'completed', message: { id: 'q1:a', lit: ['driver'] } });
        for (const secret of ['Launches executors', 'starts executors']) expect(raw).not.toContain(secret);
        expect(prompts.at(-1)).toContain('Circled: driver');
        const kept = (await overview(topicId)).board.messages;
        expect(kept.map((message: { id: string }) => message.id)).toEqual(['q1', 'q1:a']);
    });

    it('stops the provider and keeps what had arrived when the learner stops the answer', async () => {
        const topicId = await createLesson();
        await make(topicId);
        streamHold = true;
        streamChunks = ['The Driver first needs resources. '];
        const stop = new AbortController();

        const pending = questionPackets(topicId, { id: 'q2', question: 'Why?' }, stop.signal).catch(error => error);
        await waitFor(() => prompts.length === 2);
        await new Promise(r => setTimeout(r, 300));
        stop.abort();
        await pending;
        await waitFor(() => runnerClosed >= 1);
        let kept: Array<{ id: string; stopped?: boolean; text: string }> = [];
        for (let i = 0; i < 50 && kept.length < 2; i++) {
            await new Promise(r => setTimeout(r, 40));
            kept = (await overview(topicId)).board.messages;
        }

        expect(runnerClosed).toBeGreaterThanOrEqual(1);
        expect(kept[1]).toMatchObject({ id: 'q2:a', stopped: true, text: 'The Driver first needs resources. ' });
    });

    it('saves nothing for an answer that failed', async () => {
        const topicId = await createLesson();
        await make(topicId);
        failWith = 429;

        const { status } = await questionPackets(topicId, { id: 'q3', question: 'Why?' });

        expect([200, 429]).toContain(status);
        expect((await overview(topicId)).board.messages).toEqual([]);
    });

    it('refuses a question about a part the board does not have, and one for a lesson with no board', async () => {
        const topicId = await createLesson();
        expect((await send(topicId, 'POST', '/questions/stream', { id: 'q4', question: 'x' })).status).toBe(404);
        await make(topicId);
        expect((await send(topicId, 'POST', '/questions/stream', { id: 'q4', question: 'x', partId: 'ghost' })).status).toBe(400);
    });

    it('judges an objection, keeps it with the board, and holds its correction back until the answer is shown', async () => {
        const topicId = await createLesson();
        await make(topicId);
        replies = [JSON.stringify({ verdict: 'too_simple', reply: 'The board leaves out that they report back.', quote: '', at: '', correction: 'The manager launches executors, and they report back.' })];

        const response = await send(topicId, 'POST', '/objections', { id: 'o1', objection: 'It leaves out the reporting' });
        const text = await response.text();

        expect(response.status).toBe(200);
        expect(JSON.parse(text).data).toMatchObject({ verdict: 'too_simple', correction: '' });
        expect(text).not.toContain('launches executors');
        expect((await overview(topicId)).board).toMatchObject({ doubted: true });
        const revealed = await (await send(topicId, 'POST', '/reveal')).json();
        expect(revealed.data.objections[0].correction).toContain('launches executors');
        expect((await send(topicId, 'PATCH', '', { stillDisagrees: true, askDraft: 'later' })).status).toBe(200);
        expect((await overview(topicId)).board).toMatchObject({ stillDisagrees: true, askDraft: 'later' });
    });
});

async function waitFor(done: () => boolean, ms = 5000) {
    const until = Date.now() + ms;
    while (!done() && Date.now() < until) await new Promise(r => setTimeout(r, 20));
}
