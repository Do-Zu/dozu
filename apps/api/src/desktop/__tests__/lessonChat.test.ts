/**
 * The lesson chat over real HTTP on the Desktop App's database: routes, controller, service, retrieval with the real
 * embedding model, the AI SDK's OpenAI-compatible provider, and a fake runner that answers like Ollama does.
 */
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { sql } from 'drizzle-orm';
import { createEmptyProviderResolver, createStaticProviderResolver, setProviderResolver } from '@/ai';
import { errorHandler } from '@/controllers/generate/v4/__tests__/errorHandler';
import { haveModel } from '@/embedding/__tests__/withModel';
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';

jest.setTimeout(300_000);

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

interface RunnerRequest {
    stream: boolean;
    prompt: string;
    system: string;
}

let dataDir: string;
let runner: http.Server;
let app: http.Server;
let appUrl: string;
let requests: RunnerRequest[];
let rewrite: string;
let answer: (res: http.ServerResponse) => void;
let failWith: number | undefined;

const chunk = (content: string, finish: string | null = null) =>
    `data: ${JSON.stringify({
        id: 'c',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'fake-model',
        choices: [{ index: 0, delta: content ? { role: 'assistant', content } : {}, finish_reason: finish }],
    })}\n\n`;

const endingWith =
    (finish: 'stop' | 'length', parts: string[]) =>
    (res: http.ServerResponse) => {
        parts.forEach(part => res.write(chunk(part)));
        res.write(chunk('', finish));
        res.end('data: [DONE]\n\n');
    };

const replyWith = (...parts: string[]) => endingWith('stop', parts);
/** A reply the model could not finish within its output limit. */
const cutOffAfter = (...parts: string[]) => endingWith('length', parts);

const listen = (server: http.Server) =>
    new Promise<number>(resolve => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));

const textOf = (content: unknown): string =>
    typeof content === 'string' ? content : (content as Array<{ text?: string }>).map(part => part.text ?? '').join('');

beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-chat-'));
    const { startDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await startDesktopDatabase({ DOZU_DESKTOP: '1', DOZU_DATA_DIR: dataDir }, { createJobQueue: () => new InMemoryJobQueue() });

    runner = http.createServer((req, res) => {
        let raw = '';
        req.on('data', part => (raw += part));
        req.on('end', () => {
            const body = JSON.parse(raw) as { stream?: boolean; messages: Array<{ role: string; content: unknown }> };
            const of = (role: string) => body.messages.filter(m => m.role === role).map(m => textOf(m.content)).join('\n');
            requests.push({ stream: body.stream === true, prompt: of('user'), system: of('system') });
            if (failWith) {
                res.writeHead(failWith, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ error: { message: `fake ${failWith}` } }));
            } else if (body.stream) {
                res.writeHead(200, { 'content-type': 'text/event-stream' });
                answer(res);
            } else {
                res.writeHead(200, { 'content-type': 'application/json' });
                res.end(
                    JSON.stringify({
                        id: 'r',
                        object: 'chat.completion',
                        created: 1,
                        model: 'fake-model',
                        choices: [{ index: 0, message: { role: 'assistant', content: rewrite }, finish_reason: 'stop' }],
                    })
                );
            }
        });
    });
    const runnerPort = await listen(runner);

    const { default: topicRoutes } = await import('@/routes/topic/topic.routes');
    const api = express();
    api.use(express.json());
    api.use('/api/topics', topicRoutes);
    api.use(errorHandler);
    app = http.createServer(api);
    appUrl = `http://127.0.0.1:${await listen(app)}/api/topics`;

    connect = () =>
        setProviderResolver(
            createStaticProviderResolver(
                { id: 'local', kind: 'openai-compatible', baseUrl: `http://127.0.0.1:${runnerPort}/v1` },
                'fake-model'
            )
        );
});

let connect: () => void;

beforeEach(() => {
    requests = [];
    failWith = undefined;
    rewrite = '{"scope":"part","queries":[]}';
    answer = replyWith('Stress shortens telomeres ', '[03:28].');
    connect();
});

afterAll(async () => {
    runner.closeAllConnections();
    app.closeAllConnections();
    await Promise.all([new Promise(r => runner.close(r)), new Promise(r => app.close(r))]);
    const { stopDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await stopDesktopDatabase();
    const { localEmbedder } = await import('@/embedding');
    await localEmbedder.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

const database = async () => (await import('@/libs/drizzleClient.lib')).db();

interface Segment {
    startTime: number;
    endTime: number;
    text: string;
}

/** A lesson (topic) with its resource, as creating it from a YouTube video leaves it. */
async function createLesson(segments: Segment[], contentType = 'youtube'): Promise<number> {
    const db = await database();
    const created = await db.execute(sql`insert into topics (user_id, name) values (1, 'How stress works') returning topic_id`);
    const topicId = (created.rows[0] as { topic_id: number }).topic_id;
    await db.execute(sql`
        insert into input_set (user_id, topic_id, title, content_type, metadata)
        values (1, ${topicId}, 'video', ${contentType}, ${JSON.stringify({ content: segments })}::jsonb)`);
    return topicId;
}

const shortLesson = () =>
    createLesson([
        { startTime: 0, endTime: 30, text: 'Today we talk about stress.' },
        { startTime: 208, endTime: 230, text: 'Chronic stress shortens telomeres.' },
    ]);

const ask = (topicId: number, message: string, extra: Record<string, unknown> = {}, signal?: AbortSignal) =>
    fetch(`${appUrl}/${topicId}/chat/stream`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message, ...extra }),
        signal,
    });

const packetsOf = async (response: Response) =>
    (await response.text())
        .split('\n\n')
        .filter(Boolean)
        .map(line => JSON.parse(line.replace(/^data: /, '')));

const chatOf = async (topicId: number) => (await (await fetch(`${appUrl}/${topicId}/chat`)).json()).data;

const saved = async (topicId: number) =>
    (await chatOf(topicId)).messages.map((m: { role: string; content: string }) => [m.role, m.content]);

describe('the chat of a lesson', () => {
    it('starts empty, and says it can answer', async () => {
        const topicId = await shortLesson();

        await expect(chatOf(topicId)).resolves.toEqual({
            available: true,
            sourceKind: 'video',
            providerReady: true,
            messages: [],
        });
    });

    it('streams the reply to a short lesson in one call, and saves the exchange', async () => {
        const topicId = await shortLesson();

        const packets = await packetsOf(await ask(topicId, 'What does stress do?', { position: 221.4 }));

        expect(packets).toEqual([
            { status: 'connected' },
            { status: 'connected', data: 'Stress shortens telomeres ' },
            { status: 'connected', data: '[03:28].' },
            { status: 'completed' },
        ]);
        expect(requests).toHaveLength(1);
        expect(requests[0].system).toContain('[general]');
        expect(requests[0].prompt).toContain('[03:28] Chronic stress shortens telomeres.');
        expect(requests[0].prompt).toContain('The learner is at 03:41 in the video.');
        await expect(saved(topicId)).resolves.toEqual([
            ['user', 'What does stress do?'],
            ['assistant', 'Stress shortens telomeres [03:28].'],
        ]);
    });

    it('sends the conversation with a follow-up, and Clear starts over', async () => {
        const topicId = await shortLesson();
        await (await ask(topicId, 'What does stress do?')).text();
        await (await ask(topicId, 'why?')).text();

        expect(requests[1].prompt).toContain('Conversation so far:\nLearner: What does stress do?\nAssistant: Stress shortens');

        const cleared = await fetch(`${appUrl}/${topicId}/chat`, { method: 'DELETE' });

        expect(cleared.status).toBe(200);
        await expect(saved(topicId)).resolves.toEqual([]);
    });

    it('says that a reply was cut off at the output limit, also when it is read again', async () => {
        const topicId = await shortLesson();
        answer = cutOffAfter('The three steps are: first, the');

        const packets = await packetsOf(await ask(topicId, 'What are the steps?'));

        expect(packets.pop()).toEqual({ status: 'completed', truncated: true });
        expect((await chatOf(topicId)).messages).toMatchObject([
            { role: 'user', truncated: false },
            { role: 'assistant', content: 'The three steps are: first, the', truncated: true },
        ]);
    });

    it('shows the model where a long cut-off reply stopped, so it can continue', async () => {
        const topicId = await shortLesson();
        answer = cutOffAfter(`It begins here. ${'More detail. '.repeat(300)}and then it stops at the`);
        await (await ask(topicId, 'Explain everything.')).text();
        answer = replyWith('end.');

        await (await ask(topicId, 'Continue')).text();

        expect(requests[1].prompt).toContain('It begins here.');
        expect(requests[1].prompt).toContain('and then it stops at the\n(This reply was cut off here.)');
    });

    it('saves nothing when the Provider fails', async () => {
        const topicId = await shortLesson();
        failWith = 429;

        const packets = await packetsOf(await ask(topicId, 'What does stress do?'));

        expect(packets.pop()).toMatchObject({ status: 'error', code: 'usage_limit' });
        expect(requests).toHaveLength(1);
        await expect(saved(topicId)).resolves.toEqual([]);
    });

    it('keeps what had arrived when the learner stops the reply', async () => {
        const topicId = await shortLesson();
        answer = res => void res.write(chunk('Half an ans'));
        const stop = new AbortController();

        const response = await ask(topicId, 'What does stress do?', {}, stop.signal);
        const reader = response.body!.getReader();
        let seen = '';
        while (!seen.includes('Half an ans')) seen += new TextDecoder().decode((await reader.read()).value);
        stop.abort();

        for (let i = 0; i < 100 && (await saved(topicId)).length === 0; i++) await new Promise(r => setTimeout(r, 50));
        await expect(saved(topicId)).resolves.toEqual([
            ['user', 'What does stress do?'],
            ['assistant', 'Half an ans'],
        ]);
    });

    it('says when no AI provider is set up, without failing the screen', async () => {
        const topicId = await shortLesson();
        setProviderResolver(createEmptyProviderResolver());

        await expect(chatOf(topicId)).resolves.toMatchObject({ available: true, providerReady: false });
        const packets = await packetsOf(await ask(topicId, 'Hello'));
        expect(packets.pop()).toMatchObject({ status: 'error', code: 'no_provider' });
    });

    it('is not available for a website lesson', async () => {
        const topicId = await createLesson([], 'website');

        await expect(chatOf(topicId)).resolves.toMatchObject({ available: false, sourceKind: null });
        const refused = await ask(topicId, 'Hello');
        expect(refused.status).toBe(400);
        expect(requests).toEqual([]);
    });

    it('refuses an empty message before calling the Provider', async () => {
        const topicId = await shortLesson();

        expect((await ask(topicId, '   ')).status).toBe(400);
        expect(requests).toEqual([]);
    });

    it('goes with its topic when the topic is deleted', async () => {
        const topicId = await shortLesson();
        await (await ask(topicId, 'What does stress do?')).text();

        const db = await database();
        await db.execute(sql`delete from topics where topic_id = ${topicId}`);

        const left = await db.execute(sql`select count(*)::int as n from lesson_chat_messages where topic_id = ${topicId}`);
        expect(left.rows[0]).toEqual({ n: 0 });
    });

    (haveModel ? it : it.skip)('searches a long lesson by meaning and sends only what matches', async () => {
        const subjects = [
            'We slice onions thinly and fry them in butter until they turn golden and sweet.',
            'The planets orbit the sun and the outer ones take many years for one revolution.',
            'A bridge spreads the weight of the traffic through its arches into the ground.',
            'Gardeners prune roses in late winter so new shoots grow strong in the spring.',
            'The orchestra tunes to the oboe before the conductor walks onto the stage.',
            'Sailors read the direction of the wind from the flags and the ripples on water.',
        ];
        const relevant =
            'Long lasting anxiety wears down the protective caps at the ends of our chromosomes, so cells grow old sooner.';
        const segments = Array.from({ length: 48 }, (_, i) => ({
            startTime: i * 60,
            endTime: i * 60 + 60,
            text: `Part ${i}. ${Array.from({ length: 4 }, () => (i === 37 ? relevant : subjects[i % subjects.length])).join(' ')}`,
        }));
        const topicId = await createLesson(segments);
        const { youtubeEmbeddingService } = await import('@/services/embedding/v1/strategies/YoutubeEmbeddingStrategy');
        await youtubeEmbeddingService.process({
            type: 'youtube',
            topicId,
            metadata: {
                videoInfo: { videoId: 'aaaaaaaaaaa', duration: '2880' },
                wordCount: 4000,
                lengthContent: 20_000,
                segments: segments.map(s => ({ text: s.text, startSecond: s.startTime })),
            },
        });
        rewrite = '{"scope":"part","queries":["how stress ages our cells"]}';

        // no word of the question is in the relevant part: only its meaning can find it
        await (await ask(topicId, 'Does worrying make us age?')).text();

        expect(requests.map(r => r.stream)).toEqual([false, true]);
        expect(requests[1].prompt).toContain('[37:00] Part 37.');
        expect(requests[1].prompt).toContain('…');
        expect(requests[1].prompt.split(/\s+/).length).toBeLessThan(2200);
    });
});
