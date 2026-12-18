/* eslint-disable no-undef */
/**
 * The whole v4 path over real HTTP: Express route, controller, service, LlmClient, the AI SDK's OpenAI-compatible
 * provider, and a fake runner that streams server-sent events like Ollama or LM Studio do. No key, no real model.
 */
import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createStaticProviderResolver, setProviderResolver } from '@/ai';
import { streamGeneration } from '../generate.controller';
import { errorHandler } from './errorHandler';

const chunk = (content: string, finish: string | null = null) =>
    `data: ${JSON.stringify({
        id: 'c',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'fake-model',
        choices: [{ index: 0, delta: content ? { role: 'assistant', content } : {}, finish_reason: finish }],
    })}\n\n`;

const listen = (server: http.Server) =>
    new Promise<number>(resolve =>
        server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port))
    );

let runner: http.Server;
let app: http.Server;
let appPort: number;
let runnerRequests: Array<{ body: Record<string, unknown>; closed: Promise<void> }> = [];
let runnerScript: (res: http.ServerResponse) => void;
let runnerFailsWith: number | undefined;

beforeEach(async () => {
    runnerRequests = [];
    runnerFailsWith = undefined;
    runner = http.createServer((req, res) => {
        let raw = '';
        req.on('data', part => (raw += part));
        req.on('end', () => {
            runnerRequests.push({
                body: JSON.parse(raw),
                closed: new Promise<void>(resolve => res.on('close', () => resolve())),
            });
            if (runnerFailsWith) {
                res.writeHead(runnerFailsWith, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ error: { message: `fake ${runnerFailsWith}` } }));
                return;
            }
            res.writeHead(200, { 'content-type': 'text/event-stream' });
            runnerScript(res);
        });
    });
    const runnerPort = await listen(runner);

    setProviderResolver(
        createStaticProviderResolver(
            { id: 'local', kind: 'openai-compatible', baseUrl: `http://127.0.0.1:${runnerPort}/v1` },
            'fake-model'
        )
    );

    const api = express();
    api.use(express.json());
    api.post('/generate/v4/stream', (req, res, next) => streamGeneration(req, res).catch(next));
    api.use(errorHandler);
    app = http.createServer(api);
    appPort = await listen(app);
});

afterEach(async () => {
    runner.closeAllConnections();
    app.closeAllConnections();
    await Promise.all([new Promise(r => runner.close(r)), new Promise(r => app.close(r))]);
});

const post = (body: unknown, signal?: AbortSignal) =>
    fetch(`http://127.0.0.1:${appPort}/generate/v4/stream`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal,
    });

const packetsOf = (text: string) =>
    text
        .split('\n\n')
        .filter(Boolean)
        .map(line => JSON.parse(line.replace(/^data: /, '')));

describe('POST /generate/v4/stream against a local runner', () => {
    it('streams the runner’s text to the client, then completes', async () => {
        runnerScript = res => {
            res.write(chunk('[{"q":"What is X?",'));
            res.write(chunk('"a":"Y","type":"term"}]'));
            res.write(chunk('', 'stop'));
            res.end('data: [DONE]\n\n');
        };

        const response = await post({ content: 'Plants make sugar', type: 'flashcard' });
        const packets = packetsOf(await response.text());

        expect(response.headers.get('content-type')).toContain('text/event-stream');
        expect(packets).toEqual([
            { status: 'connected' },
            { status: 'connected', data: '[{"q":"What is X?",' },
            { status: 'connected', data: '"a":"Y","type":"term"}]' },
            { status: 'completed' },
        ]);
        expect(runnerRequests[0].body).toMatchObject({ model: 'fake-model', stream: true });
        expect(runnerRequests[0].body).not.toHaveProperty('response_format');
    });

    it('reports a reply that does not match the flashcard format as an error packet', async () => {
        runnerScript = res => {
            res.write(chunk('[{"q":"only a question"}]'));
            res.write(chunk('', 'stop'));
            res.end('data: [DONE]\n\n');
        };

        const packets = packetsOf(await (await post({ content: 'c', type: 'flashcard' })).text());

        expect(packets.pop()).toMatchObject({ status: 'error', message: expect.stringContaining('flashcards format') });
    });

    // The Provider may be billed per request, so a failure is shown once and never re-run by itself.
    it.each([
        [429, 'usage_limit'],
        [500, 'provider_error'],
    ])('asks the Provider once when it answers %i, then reports %s', async (status, code) => {
        runnerFailsWith = status;

        const packets = packetsOf(await (await post({ content: 'c', type: 'flashcard' })).text());

        const last = packets.pop();
        expect(last).toMatchObject({ status: 'error', code });
        expect(last.message).toContain(`fake ${status}`);
        // Only a failure that may be a broken connection tells the Learner to check it; a rate limit does not.
        expect(last.message.includes('Check your connection')).toBe(code === 'provider_error');
        expect(runnerRequests).toHaveLength(1);
    });

    it('answers a bad request with a 400 and never calls the runner', async () => {
        const response = await post({ content: 'c', type: 'poem' });

        expect(response.status).toBe(400);
        expect(runnerRequests).toHaveLength(0);
    });

    it('stops the runner’s generation when the client goes away', async () => {
        runnerScript = res => {
            res.write(chunk('[{"q"')); // then the runner keeps "thinking"
        };
        const leave = new AbortController();

        const response = await post({ content: 'c', type: 'flashcard' }, leave.signal);
        const reader = response.body!.getReader();
        await reader.read(); // the stream has started
        await reader.read();
        leave.abort();

        await expect(
            Promise.race([
                runnerRequests[0].closed,
                new Promise((_, no) => setTimeout(() => no(new Error('runner still generating')), 5000)),
            ])
        ).resolves.toBeUndefined();
    });
});
