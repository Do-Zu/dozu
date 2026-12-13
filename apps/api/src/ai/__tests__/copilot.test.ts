/* eslint-disable no-undef */
import { generateText, streamText } from 'ai';
import { ProviderError } from '../errors';
import { createLlmClient } from '../llmClient';
import { copilot, createCopilotModel, createCopilotProvider, toSessionPrompt } from '../providers/copilot';
import { runtimeEnv, type CopilotRuntime } from '../providers/copilotRuntime';

const TOKEN = 'gho_secretToken123';
const INPUT = { connectionId: 'conn-1', apiKey: TOKEN };

type Event = { type: string; data: Record<string, unknown>; agentId?: string };

const delta = (text: string): Event => ({ type: 'assistant.message_delta', data: { deltaContent: text } });
const IDLE: Event = { type: 'session.idle', data: {} };
const reply = (...texts: string[]): Event[] => [
    ...texts.map(delta),
    { type: 'assistant.usage', data: { inputTokens: 7, outputTokens: 3, finishReason: 'stop' } },
    IDLE,
];

/** An SDK client that answers each session with the events given to it. */
function fakeRuntime(events: Event[] = reply('hi'), models: unknown[] = []) {
    const sessions: Array<Record<string, unknown>> = [];
    const prompts: string[] = [];
    const session = {
        sessionId: 'session-1',
        handler: undefined as ((event: Event) => void) | undefined,
        on: jest.fn((handler: (event: Event) => void) => {
            session.handler = handler;
            return () => undefined;
        }),
        send: jest.fn(async ({ prompt }: { prompt: string }) => {
            prompts.push(prompt);
            queueMicrotask(() => events.forEach(event => session.handler?.(event)));
        }),
        abort: jest.fn(async () => undefined),
        disconnect: jest.fn(async () => undefined),
    };
    const client = {
        createSession: jest.fn(async (config: Record<string, unknown>) => {
            sessions.push(config);
            return session;
        }),
        deleteSession: jest.fn(async () => undefined),
        rpc: { models: { list: jest.fn(async () => ({ models })) } },
        forceStop: jest.fn(async () => undefined),
    };
    const runtime = {
        connect: jest.fn(async () => ({ client, workingDirectory: '/empty' })),
        reset: jest.fn(),
    };
    return { runtime: runtime as unknown as CopilotRuntime, reset: runtime.reset, client, session, sessions, prompts };
}

const model = (runtime: CopilotRuntime) => createCopilotModel(runtime, INPUT, 'gpt-x');

describe('the Copilot model', () => {
    it('opens a session with no tools, our instructions only, and every permission refused', async () => {
        const fake = fakeRuntime();

        await generateText({ model: model(fake.runtime), system: 'Be brief.', prompt: 'hello' });

        const config = fake.sessions[0] as any;
        expect(config).toMatchObject({
            model: 'gpt-x',
            workingDirectory: '/empty',
            systemMessage: { mode: 'replace', content: 'Be brief.' },
            tools: { availableTools: [] },
            enableConfigDiscovery: false,
            github: { token: TOKEN },
        });
        expect(await config.permissions.onRequest({ kind: 'shell' })).toEqual({ kind: 'reject' });
        expect(fake.prompts).toEqual(['hello']);
    });

    it('returns the reply and its usage, then deletes the session so nothing stays on disk', async () => {
        const fake = fakeRuntime(reply('one ', 'two'));

        const result = await generateText({ model: model(fake.runtime), prompt: 'count' });

        expect(result.text).toBe('one two');
        expect(result.finishReason).toBe('stop');
        expect(result.usage).toMatchObject({ inputTokens: 7, outputTokens: 3 });
        expect(fake.client.deleteSession).toHaveBeenCalledWith('session-1');
    });

    it('streams the reply in pieces and ignores what a sub-agent says', async () => {
        const fake = fakeRuntime([{ ...delta('noise'), agentId: 'sub' }, ...reply('a', 'b')]);

        const pieces: string[] = [];
        for await (const piece of streamText({ model: model(fake.runtime), prompt: 'go' }).textStream) {
            pieces.push(piece);
        }

        expect(pieces).toEqual(['a', 'b']);
    });

    it('takes the whole message when a model does not stream', async () => {
        const fake = fakeRuntime([{ type: 'assistant.message', data: { content: 'all at once' } }, IDLE]);

        const result = await generateText({ model: model(fake.runtime), prompt: 'go' });

        expect(result.text).toBe('all at once');
    });

    it.each([
        [{ errorType: 'quota', message: 'out' }, 429, /usage limit/],
        [{ errorType: 'authentication', message: `bad ${TOKEN}` }, 502, /sign in again/],
        [{ errorType: 'query', message: `boom ${TOKEN}`, statusCode: 500 }, 502, /could not complete the request: boom \*\*\*/],
    ])('turns %j into an error the Learner can read, without the token', async (data, statusCode, message) => {
        const fake = fakeRuntime([{ type: 'session.error', data }]);

        const error = await generateText({ model: model(fake.runtime), prompt: 'go', maxRetries: 0 }).catch(e => e);

        expect(error).toBeInstanceOf(ProviderError);
        expect(error.statusCode).toBe(statusCode);
        expect(error.message).toMatch(message);
        expect(error.message).not.toContain(TOKEN);
        expect(fake.client.deleteSession).toHaveBeenCalled();
    });

    it('stops the session and rejects when the request is aborted', async () => {
        const fake = fakeRuntime([delta('start')]);
        const stop = new AbortController();

        const running = generateText({ model: model(fake.runtime), prompt: 'long', abortSignal: stop.signal });
        setImmediate(() => stop.abort());

        await expect(running).rejects.toMatchObject({ name: 'AbortError' });
        expect(fake.session.abort).toHaveBeenCalled();
        expect(fake.client.deleteSession).toHaveBeenCalled();
    });

    it('restarts the runtime next time when its connection is gone', async () => {
        const fake = fakeRuntime();
        fake.client.createSession.mockRejectedValueOnce(new Error('Client not connected'));

        await expect(generateText({ model: model(fake.runtime), prompt: 'go', maxRetries: 0 })).rejects.toThrow(
            /stopped unexpectedly/
        );
        expect(fake.reset).toHaveBeenCalled();
    });

    it('serves the structured generation the app asks for', async () => {
        const fake = fakeRuntime(reply('```json\n[{"q":"2+2","a":"4","type":"basic"}]\n```'));
        const llm = createLlmClient({
            resolver: {
                resolve: async () => ({
                    model: model(fake.runtime),
                    capabilities: copilot.capabilities('gpt-x'),
                    selection: { connectionId: 'conn-1', modelId: 'gpt-x' },
                }),
                listModels: async () => [],
            },
        });

        const result = await llm.generate('FLASH_CARD', 'Make one card');

        expect(result.data).toEqual([{ q: '2+2', a: '4', type: 'basic' }]);
    });
});

describe('toSessionPrompt', () => {
    it('writes a conversation out, so the repair of an unreadable reply still works', () => {
        const { system, prompt } = toSessionPrompt([
            { role: 'user', content: [{ type: 'text', text: 'make cards' }] },
            { role: 'assistant', content: [{ type: 'text', text: 'not json' }] },
            { role: 'user', content: [{ type: 'text', text: 'try again' }] },
        ]);

        expect(system).toBe('You are a helpful assistant.');
        expect(prompt).toBe(
            'User:\nmake cards\n\nAssistant:\nnot json\n\nUser:\ntry again\n\nAnswer the last User message.'
        );
    });
});

describe('the Copilot model list', () => {
    const list = (models: unknown[]) =>
        createCopilotProvider(fakeRuntime([], models).runtime).listModels(INPUT, jest.fn());

    it('offers the enabled models with their names and context sizes', async () => {
        const models = await list([
            { id: 'a', name: 'Model A', capabilities: { limits: { max_context_window_tokens: 1000 } } },
            { id: 'b', name: 'Model B', capabilities: { limits: {} }, policy: { state: 'disabled' } },
            { id: 'c', name: 'Model C', capabilities: { limits: {} } },
        ]);

        expect(models).toEqual([
            { id: 'a', label: 'Model A', contextWindow: 1000 },
            { id: 'c', label: 'Model C' },
        ]);
    });

    it('offers automatic selection when the plan lists no model', async () => {
        expect(await list([])).toEqual([{ id: 'auto', label: 'Auto' }]);
    });

    it('asks with the connection token and reports a refused one without it', async () => {
        const fake = fakeRuntime();
        fake.client.rpc.models.list.mockRejectedValueOnce(
            new Error(`Failed to fetch Copilot user info: 401 Unauthorized ${TOKEN}`)
        );

        const error = await createCopilotProvider(fake.runtime)
            .listModels(INPUT, jest.fn())
            .catch(e => e);

        expect(fake.client.rpc.models.list).toHaveBeenCalledWith({ gitHubToken: TOKEN });
        expect(error.providerStatus).toBe(401);
        expect(error.message).not.toContain(TOKEN);
    });
});

describe('a runtime that has died', () => {
    it('is started again after listing models finds it gone', async () => {
        const fake = fakeRuntime();
        // the SDK's `rpc` getter throws, it does not reject
        Object.defineProperty(fake.client, 'rpc', {
            get: () => {
                throw new Error('Client is not connected. Call start() first.');
            },
        });

        const error = await createCopilotProvider(fake.runtime)
            .listModels(INPUT, jest.fn())
            .catch(e => e);

        expect(error).toBeInstanceOf(ProviderError);
        expect(fake.reset).toHaveBeenCalled();
    });
});

describe('the runtime environment', () => {
    it('passes on what a process needs and none of our secrets or tokens', () => {
        expect(
            runtimeEnv({
                PATH: '/bin',
                HTTPS_PROXY: 'http://proxy',
                DOZU_LAUNCH_TOKEN: 'launch',
                DOZU_DEV_AI_KEY: 'sk-dev',
                GH_TOKEN: 'gho_ambient',
                GITHUB_TOKEN: 'gho_ambient',
            })
        ).toEqual({ PATH: '/bin', HTTPS_PROXY: 'http://proxy', COPILOT_TELEMETRY_DISABLED: 'true' });
    });
});
