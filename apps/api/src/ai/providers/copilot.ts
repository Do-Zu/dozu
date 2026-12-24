import type { LanguageModel } from 'ai';
import { BadRequest } from '@/core/error';
import { ProviderError, withStreamErrorCode } from '../errors';
import type { ProviderModel } from '../types';
import { createCopilotRuntime, type CopilotRuntime, type RunningCopilot } from './copilotRuntime';
import type { ModelInput, ProviderDefinition } from './definition';

/**
 * GitHub Copilot through the Copilot SDK (#81, ADR 0011). The SDK runs an agent, not a completion API, so this is an
 * AI SDK language model over one fresh agent session per request: no tools, no discovery, our system prompt in place
 * of the agent's, and every permission request refused.
 */

type LanguageModelV3 = Extract<LanguageModel, { specificationVersion: 'v3' }>;
type CallOptions = Parameters<LanguageModelV3['doStream']>[0];
type StreamPart =
    Awaited<ReturnType<LanguageModelV3['doStream']>>['stream'] extends ReadableStream<infer Part> ? Part : never;
type Warnings = Awaited<ReturnType<LanguageModelV3['doGenerate']>>['warnings'];
type Usage = Awaited<ReturnType<LanguageModelV3['doGenerate']>>['usage'];
type FinishReason = Awaited<ReturnType<LanguageModelV3['doGenerate']>>['finishReason'];

/** A request that produces no event at all for this long is given up. */
export const IDLE_TIMEOUT_MS = 3 * 60_000;

/** Replaces the agent's own instructions when the caller has none: without it the runtime keeps them. */
const DEFAULT_INSTRUCTIONS = 'You are a helpful assistant.';

const TEXT_ID = '0';

const scrub = (text: string, token: string): string =>
    text.split(token).join('***').replace(/\b(gh[a-z]_|github_pat_)[A-Za-z0-9_]+/g, '***');

/** What the Learner reads when Copilot refuses or fails. Never holds the token. */
export function copilotError(token: string, detail: string, status?: number, errorType?: string): ProviderError {
    const http = status ?? Number(/\b(401|402|403|429)\b/.exec(detail)?.[1] ?? 0);

    if (http === 429 || http === 402 || errorType === 'rate_limit' || errorType === 'quota') {
        return new ProviderError(
            'You have reached a usage limit of your Copilot plan. Try again later or choose another model.',
            429
        );
    }
    if (http === 401 || errorType === 'authentication') {
        return new ProviderError(
            'GitHub did not accept your Copilot sign-in. Remove this connection in Settings and sign in again.',
            401
        );
    }
    if (http === 403 || errorType === 'authorization') {
        return new ProviderError(
            'GitHub Copilot refused the request. Check that your account has a Copilot plan that allows this model.',
            403
        );
    }
    if (errorType === 'context_limit') {
        return new ProviderError(
            'This content is too long for the chosen model. Choose a model with a larger context window.',
            413
        );
    }
    return new ProviderError(`GitHub Copilot could not complete the request: ${scrub(detail, token).slice(0, 300)}`, 502);
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** The runtime process is gone or its connection is closed: start another one next time. */
const RUNTIME_GONE = /not connected|connection (is )?(closed|disposed)|exited|EPIPE|ECONNRESET/i;

function failure(runtime: CopilotRuntime, token: string, error: unknown): ProviderError {
    const detail = messageOf(error);
    if (RUNTIME_GONE.test(detail)) {
        runtime.reset();
        return new ProviderError('GitHub Copilot stopped unexpectedly. Try again.', 502);
    }
    return copilotError(token, detail);
}

function tokenOf({ apiKey }: ModelInput): string {
    if (!apiKey) throw withStreamErrorCode(new BadRequest('Sign in to GitHub Copilot again'), 'signin_required');
    return apiKey;
}

async function connect(runtime: CopilotRuntime, token: string): Promise<RunningCopilot> {
    try {
        return await runtime.connect();
    } catch (error) {
        throw copilotError(token, `it could not be started (${messageOf(error)})`);
    }
}

/**
 * An agent session takes one message, so a conversation (the repair of an unreadable reply is one) is written out as a
 * transcript.
 */
export function toSessionPrompt(prompt: CallOptions['prompt']): { system: string; prompt: string } {
    const instructions: string[] = [];
    const turns: Array<{ speaker: 'User' | 'Assistant'; text: string }> = [];

    for (const message of prompt) {
        if (message.role === 'system') {
            instructions.push(message.content);
            continue;
        }
        if (message.role === 'tool') throw new BadRequest('GitHub Copilot connections take text only');
        const text = message.content
            .filter(part => part.type !== 'reasoning')
            .map(part => {
                if (part.type !== 'text') throw new BadRequest('GitHub Copilot connections take text only');
                return part.text;
            })
            .join('\n');
        turns.push({ speaker: message.role === 'user' ? 'User' : 'Assistant', text });
    }

    const single = turns.length === 1 && turns[0].speaker === 'User';
    return {
        system: instructions.join('\n\n') || DEFAULT_INSTRUCTIONS,
        prompt: single
            ? turns[0].text
            : `${turns.map(turn => `${turn.speaker}:\n${turn.text}`).join('\n\n')}\n\nAnswer the last User message.`,
    };
}

/** The agent API has no sampling settings, reply cap or JSON mode: say so instead of dropping them silently. */
const UNSUPPORTED = [
    'temperature',
    'topP',
    'topK',
    'maxOutputTokens',
    'stopSequences',
    'seed',
    'presencePenalty',
    'frequencyPenalty',
] as const;

function warningsFor(options: CallOptions): Warnings {
    const warnings: Warnings = UNSUPPORTED.filter(name => options[name] !== undefined).map(feature => ({
        type: 'unsupported',
        feature,
    }));
    if (options.responseFormat?.type === 'json') warnings.push({ type: 'unsupported', feature: 'responseFormat' });
    if (options.tools?.length) warnings.push({ type: 'unsupported', feature: 'tools' });
    return warnings;
}

function finishReasonOf(raw: string | undefined): FinishReason {
    if (raw === undefined || raw === 'stop' || raw === 'end_turn') return { unified: 'stop', raw };
    if (raw === 'length' || raw === 'max_tokens') return { unified: 'length', raw };
    if (raw === 'content_filter') return { unified: 'content-filter', raw };
    return { unified: 'other', raw };
}

const usageOf = (input: number | undefined, output: number | undefined): Usage => ({
    inputTokens: { total: input, noCache: undefined, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: output, text: undefined, reasoning: undefined },
});

async function openStream(
    runtime: CopilotRuntime,
    token: string,
    modelId: string,
    options: CallOptions
): Promise<ReadableStream<StreamPart>> {
    const { system, prompt } = toSessionPrompt(options.prompt);
    const signal = options.abortSignal;
    signal?.throwIfAborted();

    const { client, workingDirectory } = await connect(runtime, token);
    const session = await client
        .createSession({
            model: modelId,
            workingDirectory,
            systemMessage: { mode: 'replace', content: system },
            tools: { availableTools: [] },
            enableConfigDiscovery: false,
            events: { streaming: true, includeSubAgentStreamingEvents: false },
            // one reply: no context compaction, no workspace of its own
            state: { infiniteSessions: { enabled: false } },
            github: { token, telemetryEnabled: false },
            permissions: { onRequest: () => ({ kind: 'reject' }) },
        })
        .catch(error => {
            throw failure(runtime, token, error);
        });

    // deleting the session removes the prompt and reply the runtime wrote to disk
    let released = false;
    const release = async () => {
        if (released) return;
        released = true;
        await session.disconnect().catch(() => undefined);
        await client.deleteSession(session.sessionId).catch(() => undefined);
    };
    if (signal?.aborted) {
        await release();
        signal.throwIfAborted();
    }

    const warnings = warningsFor(options);
    let settle: ((emit: () => void) => void) | undefined;

    return new ReadableStream<StreamPart>({
        start(controller) {
            let done = false;
            let wrote = false;
            let input: number | undefined;
            let output: number | undefined;
            let finishReason: string | undefined;
            let watchdog: NodeJS.Timeout | undefined;

            const write = (delta: string) => {
                if (!delta) return;
                if (!wrote) controller.enqueue({ type: 'text-start', id: TEXT_ID });
                wrote = true;
                controller.enqueue({ type: 'text-delta', id: TEXT_ID, delta });
            };
            const fail = (error: unknown) =>
                settle?.(() => {
                    controller.enqueue({ type: 'error', error });
                    controller.close();
                });
            const onAbort = () => {
                void session.abort().catch(() => undefined);
                settle?.(() => controller.error(signal?.reason));
            };
            const waitForMore = () => {
                clearTimeout(watchdog);
                watchdog = setTimeout(() => {
                    void session.abort().catch(() => undefined);
                    fail(copilotError(token, 'no answer for a long time'));
                }, IDLE_TIMEOUT_MS);
            };

            settle = emit => {
                if (done) return;
                done = true;
                clearTimeout(watchdog);
                signal?.removeEventListener('abort', onAbort);
                unsubscribe();
                emit();
                void release();
            };

            const unsubscribe = session.on(event => {
                if (done) return;
                waitForMore();
                if (event.agentId) return;
                switch (event.type) {
                    case 'assistant.message_delta':
                        write(event.data.deltaContent);
                        break;
                    case 'assistant.message':
                        // the whole reply, for a model that does not stream
                        if (!wrote) write(event.data.content);
                        break;
                    case 'assistant.usage':
                        input = event.data.inputTokens;
                        output = event.data.outputTokens;
                        finishReason = event.data.finishReason;
                        break;
                    case 'session.error':
                        fail(copilotError(token, event.data.message, event.data.statusCode, event.data.errorType));
                        break;
                    case 'session.idle':
                        if (event.data.aborted) {
                            fail(copilotError(token, 'the request was stopped'));
                            break;
                        }
                        settle?.(() => {
                            if (wrote) controller.enqueue({ type: 'text-end', id: TEXT_ID });
                            controller.enqueue({
                                type: 'finish',
                                finishReason: finishReasonOf(finishReason),
                                usage: usageOf(input, output),
                            });
                            controller.close();
                        });
                        break;
                }
            });

            signal?.addEventListener('abort', onAbort, { once: true });
            controller.enqueue({ type: 'stream-start', warnings });
            waitForMore();
            session.send({ prompt }).catch(error => fail(failure(runtime, token, error)));
        },

        cancel() {
            void session.abort().catch(() => undefined);
            settle?.(() => undefined);
        },
    });
}

export function createCopilotModel(runtime: CopilotRuntime, input: ModelInput, modelId: string): LanguageModelV3 {
    const token = tokenOf(input);

    return {
        specificationVersion: 'v3',
        provider: 'copilot',
        modelId,
        supportedUrls: {},

        async doStream(options) {
            return { stream: await openStream(runtime, token, modelId, options) };
        },

        async doGenerate(options) {
            const reader = (await openStream(runtime, token, modelId, options)).getReader();
            let text = '';
            let warnings: Warnings = [];
            let finishReason = finishReasonOf(undefined);
            let usage = usageOf(undefined, undefined);
            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                if (value.type === 'stream-start') warnings = value.warnings;
                else if (value.type === 'text-delta') text += value.delta;
                else if (value.type === 'error') throw value.error;
                else if (value.type === 'finish') ({ finishReason, usage } = value);
            }
            return { content: [{ type: 'text', text }], finishReason, usage, warnings };
        },
    };
}

export function createCopilotProvider(runtime: CopilotRuntime): ProviderDefinition {
    return {
        kind: 'copilot',
        auth: 'oauth',
        createModel: (input, modelId) => createCopilotModel(runtime, input, modelId),

        // over the SDK, not HTTP, so `fetchJson` is not used
        async listModels(input): Promise<ProviderModel[]> {
            const token = tokenOf(input);
            const { client } = await connect(runtime, token);
            // `client.rpc` itself throws once the runtime is gone, so a `.catch` on the call would not see it
            let models;
            try {
                ({ models } = await client.rpc.models.list({ gitHubToken: token }));
            } catch (error) {
                throw failure(runtime, token, error);
            }
            const listed = models
                .filter(model => model.policy?.state !== 'disabled')
                .map(model => {
                    const contextWindow = model.capabilities?.limits?.max_context_window_tokens;
                    return { id: model.id, label: model.name, ...(contextWindow ? { contextWindow } : {}) };
                });
            // a plan that only allows automatic selection may list nothing to choose from
            return listed.length ? listed : [{ id: 'auto', label: 'Auto' }];
        },

        // the agent API has no JSON mode: the prompt describes the format
        capabilities: () => ({ structured: 'prompt' }),
    };
}

export const copilot = createCopilotProvider(createCopilotRuntime());
