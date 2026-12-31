import { createOpenAI } from '@ai-sdk/openai';
import { APICallError, wrapLanguageModel, type LanguageModelMiddleware } from 'ai';
import { ProviderError, withStreamErrorCode } from '../errors';
import type { ProviderModel } from '../types';
import { asList, bearer, isRecord, joinUrl, type ProviderDefinition } from './definition';

/**
 * "Sign in with ChatGPT" (#80): the Learner's ChatGPT plan, over the public Responses API with the access token the
 * Desktop App hands out. The route is a preview with its own limits, all handled here so no shared code knows them:
 * streaming only, nothing stored, no system message, no sampling settings and no reply cap.
 * https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations
 */

const BASE_URL = 'https://api.openai.com/v1';
export const MANAGE_USAGE_URL = 'https://chatgpt.com/settings/usage';

type WrapStream = NonNullable<LanguageModelMiddleware['wrapStream']>;
type StreamResult = Awaited<ReturnType<WrapStream>>;
type StreamPart = StreamResult['stream'] extends ReadableStream<infer Part> ? Part : never;
type GenerateResult = Awaited<ReturnType<NonNullable<LanguageModelMiddleware['wrapGenerate']>>>;

interface Failure {
    message: string;
    status: number;
    /** A passing problem: the SDK may try the request again. */
    temporary?: boolean;
    /** Only signing in again helps, though the status is not 401. */
    signInAgain?: boolean;
}

const SIGN_IN_AGAIN = 'Remove this provider in Settings and sign in again.';

const UNREACHABLE: Failure = {
    message: 'Could not reach ChatGPT. Check your connection.',
    status: 502,
    temporary: true,
};
const INTERRUPTED: Failure = { message: 'ChatGPT stopped before finishing the reply. Try again.', status: 502 };
const UNREADABLE: Failure = { message: 'ChatGPT sent a reply Dozu could not read. Try again.', status: 502 };

/** By `error.code`. https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery */
const BY_CODE: Record<string, Failure> = {
    subscription_sharing_user_not_eligible: {
        message: 'Your ChatGPT plan or workspace cannot be used in Dozu. Connect a provider with an API key instead.',
        status: 403,
    },
    subscription_sharing_usage_limit_exceeded: {
        message: `You have reached your ChatGPT usage limit. Manage usage: ${MANAGE_USAGE_URL}`,
        status: 429,
    },
    subscription_sharing_usage_unavailable: {
        message: 'ChatGPT could not check your usage. Try again in a moment.',
        status: 503,
        temporary: true,
    },
    subscription_sharing_user_unavailable: {
        message: 'ChatGPT is not available for your account right now. Try again in a moment.',
        status: 503,
        temporary: true,
    },
    subscription_sharing_unsupported_capability: {
        message: 'ChatGPT does not accept part of this request. Choose another model.',
        status: 400,
    },
    subscription_sharing_route_not_supported: { message: 'ChatGPT does not allow this request.', status: 403 },
    subscription_sharing_client_not_enabled: {
        message: 'ChatGPT plan use is not turned on for Dozu.',
        status: 403,
    },
    subscription_sharing_invalid_user: {
        message: `ChatGPT could not confirm your account. ${SIGN_IN_AGAIN}`,
        status: 401,
    },
    chatpass_v2_scope_not_authorized: {
        message: `This sign-in does not allow using your ChatGPT plan. ${SIGN_IN_AGAIN}`,
        status: 403,
        signInAgain: true,
    },
    chatpass_v2_invalid_authorization_context: {
        message: `This sign-in does not allow using your ChatGPT plan. ${SIGN_IN_AGAIN}`,
        status: 403,
        signInAgain: true,
    },
    context_length_exceeded: {
        message: 'This content is too long for the chosen model. Choose a model with a larger context window.',
        status: 413,
    },
    rate_limit_exceeded: { message: 'ChatGPT is limiting requests. Try again later.', status: 429 },
    model_not_found: {
        message: 'This model is not available on your ChatGPT plan. Choose another model.',
        status: 404,
    },
};

/** When there is no code we know, for example the `{ "detail": ... }` answer given before a stream opens. */
function byStatus(status: number): Failure {
    if (status === 401) return { message: `ChatGPT did not accept the sign-in. ${SIGN_IN_AGAIN}`, status };
    if (status === 403) {
        return { message: 'ChatGPT refused the request. It may not be available where you are.', status };
    }
    if (status === 429) return { message: 'ChatGPT is limiting requests. Try again later.', status };
    if (status >= 500)
        return { message: 'ChatGPT is not available right now. Try again later.', status, temporary: true };
    return { message: `ChatGPT could not complete the request (HTTP ${status}).`, status };
}

/** The error code, wherever this shape keeps it: an HTTP error body, a `response.failed` frame or a stream error. */
function codeOf(value: unknown): string | undefined {
    if (!isRecord(value)) return undefined;
    const response = isRecord(value.response) ? value.response : undefined;
    for (const holder of [value, value.data, value.error, response?.error]) {
        if (isRecord(holder) && typeof holder.code === 'string') {
            return holder.code.replace(/^subscription_sharing_v2_/, 'subscription_sharing_');
        }
    }
    return value.data === undefined ? undefined : codeOf(value.data);
}

const isAbort = (error: unknown): boolean =>
    isRecord(error) && (error.name === 'AbortError' || error.name === 'TimeoutError');

/**
 * The only way an error leaves this Provider. Every message is one written here, so nothing the Provider echoed back
 * (a token, the Learner's text) reaches the Learner or a log. A passing failure stays retryable for the SDK.
 */
function toChatGptError(error: unknown): unknown {
    if (error instanceof ProviderError || isAbort(error)) return error;

    const details = isRecord(error) ? error : undefined;
    const status = typeof details?.statusCode === 'number' ? details.statusCode : undefined;
    const code = codeOf(error);

    let failure = code ? BY_CODE[code] : undefined;
    if (!failure && status !== undefined) failure = byStatus(status);
    if (!failure) failure = APICallError.isInstance(error) || error instanceof TypeError ? UNREACHABLE : UNREADABLE;

    return asError(failure);
}

function asError({ message, status, temporary, signInAgain }: Failure): Error {
    if (signInAgain) return withStreamErrorCode(new ProviderError(message, status), 'signin_required');
    if (!temporary) return new ProviderError(message, status);
    return new APICallError({
        message,
        url: BASE_URL,
        requestBodyValues: undefined,
        statusCode: status,
        isRetryable: true,
    });
}

/**
 * The reply stream with every failure translated. A reply counts only when it completed: a stream that stops early,
 * or ends as incomplete, is an error.
 */
function checked(source: ReadableStream<StreamPart>): ReadableStream<StreamPart> {
    const reader = source.getReader();
    let failed = false;

    return new ReadableStream<StreamPart>({
        async pull(controller) {
            try {
                const { done, value } = await reader.read();
                if (done) return controller.close();

                if (value.type === 'error') {
                    failed = true;
                    return controller.enqueue({ type: 'error', error: toChatGptError(value.error) });
                }
                if (value.type === 'finish' && value.finishReason.unified !== 'stop' && !failed) {
                    controller.enqueue({ type: 'error', error: asError(INTERRUPTED) });
                }
                controller.enqueue(value);
            } catch (error) {
                if (isAbort(error)) return controller.error(error);
                failed = true;
                controller.enqueue({ type: 'error', error: toChatGptError(error) });
                controller.close();
            }
        },
        cancel: reason => reader.cancel(reason),
    });
}

/** One whole reply out of a stream, for callers that did not ask to stream. */
async function collect(stream: ReadableStream<StreamPart>): Promise<GenerateResult> {
    const reader = stream.getReader();
    const warnings: GenerateResult['warnings'] = [];
    const texts = new Map<string, string>();

    for (;;) {
        const { done, value } = await reader.read();
        if (done) throw asError(INTERRUPTED);

        if (value.type === 'stream-start') warnings.push(...value.warnings);
        else if (value.type === 'text-delta') texts.set(value.id, (texts.get(value.id) ?? '') + value.delta);
        else if (value.type === 'error') {
            void reader.cancel().catch(() => undefined);
            throw value.error;
        } else if (value.type === 'finish') {
            return {
                content: [...texts.values()].map(text => ({ type: 'text' as const, text })),
                finishReason: value.finishReason,
                usage: value.usage,
                providerMetadata: value.providerMetadata,
                warnings,
            };
        }
    }
}

const openStream = async (doStream: () => PromiseLike<StreamResult>): Promise<StreamResult> => {
    try {
        const result = await doStream();
        return { ...result, stream: checked(result.stream) };
    } catch (error) {
        throw toChatGptError(error);
    }
};

const planRoute: LanguageModelMiddleware = {
    specificationVersion: 'v3',

    transformParams: async ({ params }) => {
        const instructions: string[] = [];
        const prompt = params.prompt.filter(message => {
            if (message.role !== 'system') return true;
            instructions.push(message.content);
            return false;
        });

        return {
            ...params,
            prompt,
            temperature: undefined,
            topP: undefined,
            topK: undefined,
            maxOutputTokens: undefined,
            presencePenalty: undefined,
            frequencyPenalty: undefined,
            stopSequences: undefined,
            seed: undefined,
            providerOptions: {
                ...params.providerOptions,
                openai: {
                    ...params.providerOptions?.openai,
                    store: false,
                    ...(instructions.length > 0 ? { instructions: instructions.join('\n\n') } : {}),
                },
            },
        };
    },

    wrapStream: ({ doStream }) => openStream(doStream),
    wrapGenerate: async ({ doStream }) => collect((await openStream(doStream)).stream),
};

/** Redirects fail, so the token cannot follow one to another host. */
const noRedirect: typeof fetch = (input, init) => fetch(input, { ...init, redirect: 'error' });

function parseModels(body: unknown): ProviderModel[] {
    return asList(isRecord(body) ? body.models : undefined)
        .filter(isRecord)
        .filter(model => model.visibility === 'list' && typeof model.slug === 'string')
        .map(model => {
            const id = String(model.slug);
            return typeof model.display_name === 'string' && model.display_name
                ? { id, label: model.display_name }
                : { id };
        });
}

/**
 * `baseUrl` is replaceable so a test can use a fake API. A connection's own address is never used: the token goes to
 * OpenAI only.
 */
export function createChatGptProvider({ baseUrl = BASE_URL }: { baseUrl?: string } = {}): ProviderDefinition {
    const tokenOf = (apiKey: string | undefined): string => {
        // also keeps the SDK from falling back to an OPENAI_API_KEY in the environment
        if (!apiKey) throw new ProviderError(`ChatGPT is not signed in. ${SIGN_IN_AGAIN}`, 401);
        return apiKey;
    };

    return {
        kind: 'chatgpt',
        auth: 'oauth',
        defaultBaseUrl: baseUrl,
        createModel: ({ apiKey }, modelId) =>
            wrapLanguageModel({
                model: createOpenAI({ apiKey: tokenOf(apiKey), baseURL: baseUrl, fetch: noRedirect }).responses(
                    modelId
                ),
                middleware: planRoute,
            }),
        listModels: async ({ apiKey }, fetchJson) => {
            try {
                return parseModels(await fetchJson(joinUrl(baseUrl, '/models'), { headers: bearer(tokenOf(apiKey)) }));
            } catch (error) {
                if (error instanceof ProviderError && [401, 403].includes(error.providerStatus)) {
                    throw asError(byStatus(error.providerStatus));
                }
                throw error;
            }
        },
        // JSON Schema output is not documented for this route, so the prompt carries the format.
        capabilities: () => ({ structured: 'prompt', reasoningEffort: true }),
    };
}

export const chatgpt = createChatGptProvider();
