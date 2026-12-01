import { randomUUID } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import OpenAI from 'openai';
import { BadRequest, NotFoundError, ServiceUnavailable } from '@/core/error';
import { openDesktopProviderKey } from '@/config/desktopProviderStorage.config';
import type { IConfigParamLLM, IGenerateOptions } from '@/dtos/generate/models/GenerateContentRequestInterface';
import { startDesktopQueueProvider } from '@/libs/bullmq/desktopQueue.lib';
import { getDefaultProviderWithApiKeyAndModels, getRateLimitForModel } from '@/repositories/generate/llm/llm.repo';
import {
    extendDesktopProviderCooldown,
    getDesktopProviderCooldown,
    reserveDesktopGenerationRequest,
} from '@/repositories/generate/desktopGenerationQuota.repo';
import { generatePromptText, TYPE_PROMPT } from '@/utils/prompt';
import { STATUS_GEN } from '../utils/constant';

const MAX_CONTENT_BYTES = 2 * 1024 * 1024;
const RETENTION_SECONDS = 24 * 60 * 60;
const DEFAULT_COOLDOWN_SECONDS = 60 * 60;
const JOB_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

class ProviderCooldown extends ServiceUnavailable {
    constructor(readonly retryAt: number) {
        super('The configured generation provider is in cooldown');
    }
}

class ProviderCredentialsRejected extends ServiceUnavailable {}

const retryDelaySeconds = (header: string | undefined): number => {
    if (!header) return DEFAULT_COOLDOWN_SECONDS;
    const value = header.trim();
    const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
    return Number.isSafeInteger(seconds) && seconds >= 0 && seconds <= 2147483647
        ? Math.max(1, seconds) : DEFAULT_COOLDOWN_SECONDS;
};

interface IDesktopGenerationInput {
    ownerId: number;
    content: string;
    type: TYPE_PROMPT;
    config: IConfigParamLLM;
    options?: IGenerateOptions;
}

const loadQueue = async () => {
    const provider = await startDesktopQueueProvider();
    return provider.createQueue<IDesktopGenerationInput, unknown>('desktop-generation', {
        defaultJobOptions: {
            attempts: 3,
            backoff: { type: 'exponential', delay: 5000 },
            removeOnComplete: { age: RETENTION_SECONDS, count: 200 },
            removeOnFail: { age: RETENTION_SECONDS, count: 200 },
        },
    });
};
let queue: ReturnType<typeof loadQueue> | undefined;
const getQueue = () => (queue ??= loadQueue());

const decodeContent = (content: string) => {
    if (typeof content !== 'string' || Buffer.byteLength(content) > MAX_CONTENT_BYTES) {
        throw new BadRequest('Generation content exceeds the local size limit');
    }
    const bytes = Buffer.from(content, 'latin1');
    if (bytes.length < 2 || bytes[0] !== 0x78 || bytes.readUInt16BE(0) % 31 !== 0
        || bytes.toString('latin1') !== content) return content;

    return inflateSync(bytes, { maxOutputLength: MAX_CONTENT_BYTES }).toString('utf8');
};

const prepareCompletion = async ({ ownerId, content, type, options, config }: IDesktopGenerationInput) => {
    const { provider, apiKey, model } = await getDefaultProviderWithApiKeyAndModels().catch(() => {
        throw new ServiceUnavailable('Configure a local generation provider before generating content');
    });
    const credential = openDesktopProviderKey(apiKey.keyValue);
    if (!provider.baseUrl || !credential) throw new ServiceUnavailable('Configure a generation endpoint and key');
    const limits = await getRateLimitForModel(apiKey.keyId, model.modelId);
    const minuteLimit = limits?.requestPerMinute ?? 15;
    const dayLimit = limits?.requestPerDay ?? 1000;
    const reserved = minuteLimit > 0 && dayLimit > 0
        && await reserveDesktopGenerationRequest(ownerId, apiKey.keyId, model.modelId, minuteLimit, dayLimit);
    if (!reserved) {
        const cooldown = await getDesktopProviderCooldown(ownerId, apiKey.keyId, model.modelId);
        if (cooldown !== undefined) throw new ProviderCooldown(cooldown);
        throw new ServiceUnavailable('The configured generation provider quota or settings changed');
    }

    const client = new OpenAI({ apiKey: credential, baseURL: provider.baseUrl, maxRetries: 0, timeout: 90_000 });
    const params: OpenAI.Chat.ChatCompletionCreateParams = {
        model: model.name,
        messages: [{ role: 'user', content: generatePromptText(content, type, options) }],
        temperature: config.temperature,
        max_tokens: config.max_tokens,
        top_p: config.top_p,
        response_format: { type: type === 'SHORT_SUMMARY' ? 'text' : 'json_object' },
    };
    const handleFailure = async (error: unknown): Promise<never> => {
        if (error instanceof OpenAI.APIError) {
            if (error.status === 429) {
                await extendDesktopProviderCooldown(ownerId, apiKey.keyId, model.modelId,
                    retryDelaySeconds(error.headers?.['retry-after']));
                throw new ServiceUnavailable('The configured generation provider rate-limited the request');
            }
            if (error.status === 401 || error.status === 403) {
                throw new ProviderCredentialsRejected('The configured generation provider rejected its credentials');
            }
        }
        throw new ServiceUnavailable('The configured generation provider did not return a result');
    };

    return { client, params, handleFailure };
};

const generate = async (input: IDesktopGenerationInput) => {
    const { client, params, handleFailure } = await prepareCompletion(input);
    const completion = await client.chat.completions.create({ ...params, stream: false }).catch(handleFailure);
    const body = completion.choices[0]?.message.content?.trim();
    if (!body) throw new Error('The configured generation provider returned an empty result');
    if (input.type === 'SHORT_SUMMARY') return body;
    return Promise.resolve(body).then(text => JSON.parse(text) as unknown).catch(() => {
        throw new ServiceUnavailable('The configured generation provider returned invalid JSON');
    });
};

export const streamDesktopGeneration = async function* (input: IDesktopGenerationInput) {
    if (typeof input.content !== 'string' || !input.content.trim() || Buffer.byteLength(input.content) > MAX_CONTENT_BYTES) {
        throw new BadRequest('Generation content is empty or exceeds the local size limit');
    }
    const { client, params, handleFailure } = await prepareCompletion(input);
    const stream = await client.chat.completions.create({ ...params, stream: true }).catch(handleFailure);
    const iterator = stream[Symbol.asyncIterator]();
    let hasContent = false;
    try {
        let next = await iterator.next().catch(handleFailure);
        while (!next.done) {
            const chunk = next.value.choices[0]?.delta.content;
            if (chunk) {
                hasContent = true;
                yield { status: STATUS_GEN.connected, data: chunk };
            }
            next = await iterator.next().catch(handleFailure);
        }
    } finally {
        await iterator.return?.().catch(handleFailure);
    }
    if (!hasContent) throw new ServiceUnavailable('The configured generation provider returned an empty stream');
};

export const startDesktopGeneration = async () => {
    const { DelayedError, UnrecoverableError } = await import('bullmq-desktop');
    const provider = await startDesktopQueueProvider();
    const jobs = await getQueue();
    await jobs.waitUntilReady();
    const worker = provider.createWorker<IDesktopGenerationInput, unknown>(jobs.name, async (job, token) => {
        await job.updateProgress(10);
        const result = await generate(job.data).catch(async (error: unknown) => {
            if (error instanceof ProviderCredentialsRejected) throw new UnrecoverableError(error.message);
            if (error instanceof ProviderCooldown && token) {
                await job.moveToDelayed(Math.max(error.retryAt, Date.now() + 100), token);
                throw new DelayedError();
            }
            throw error;
        });
        await job.updateProgress(100);
        return result;
    });
    await worker.waitUntilReady();
};

export const enqueueDesktopGeneration = async (input: IDesktopGenerationInput) => {
    const content = await Promise.resolve().then(() => decodeContent(input.content)).catch(() => {
        throw new BadRequest('Generation content is invalid or exceeds the local size limit');
    });
    if (!content.trim()) throw new BadRequest('Content is required');
    const jobId = randomUUID();
    await (await getQueue()).add('generate', { ...input, content }, { jobId });
    return { jobId, timestamp: new Date().toISOString(), status: STATUS_GEN.register };
};

export const getDesktopGenerationStatus = async (ownerId: number, jobId: string) => {
    if (!JOB_ID.test(jobId)) throw new NotFoundError('Generation job not found');
    const jobs = await getQueue();
    const job = await jobs.getJob(jobId);
    if (!job || job.data.ownerId !== ownerId || (job.finishedOn && Date.now() - job.finishedOn >= RETENTION_SECONDS * 1000)) {
        throw new NotFoundError('Generation job not found');
    }
    const state = await job.getState();
    if (state === 'unknown') throw new NotFoundError('Generation job not found');
    const status = state === 'completed' ? STATUS_GEN.completed : state === 'failed' ? STATUS_GEN.error
        : state === 'active' ? STATUS_GEN.success : STATUS_GEN.register;
    const completed = state === 'completed' ? await jobs.getJob(jobId) : undefined;
    if (state === 'completed' && !completed) throw new NotFoundError('Generation job not found');
    return { jobId, status, progress: completed?.progress ?? job.progress, data: completed?.returnvalue };
};
