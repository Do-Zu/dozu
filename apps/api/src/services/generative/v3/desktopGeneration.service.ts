import { randomUUID } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import OpenAI from 'openai';
import { BadRequest, NotFoundError, ServiceUnavailable } from '@/core/error';
import type { IConfigParamLLM, IGenerateOptions } from '@/dtos/generate/models/GenerateContentRequestInterface';
import { startDesktopQueueProvider } from '@/libs/bullmq/desktopQueue.lib';
import { getDefaultProviderWithApiKeyAndModels, getRateLimitForModel } from '@/repositories/generate/llm/llm.repo';
import { reserveDesktopGenerationRequest } from '@/repositories/generate/desktopGenerationQuota.repo';
import { generatePromptText, TYPE_PROMPT } from '@/utils/prompt';
import { STATUS_GEN } from '../utils/constant';

const MAX_CONTENT_BYTES = 2 * 1024 * 1024;
const RETENTION_SECONDS = 24 * 60 * 60;
const JOB_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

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

const prepareCompletion = async ({ content, type, options, config }: Omit<IDesktopGenerationInput, 'ownerId'>) => {
    const { provider, apiKey, model } = await getDefaultProviderWithApiKeyAndModels().catch(() => {
        throw new ServiceUnavailable('Configure a local generation provider before generating content');
    });
    if (!provider.baseUrl || !apiKey.keyValue) throw new ServiceUnavailable('Configure a generation endpoint and key');
    const limits = await getRateLimitForModel(apiKey.keyId, model.modelId);
    const minuteLimit = limits?.requestPerMinute ?? 15;
    const dayLimit = limits?.requestPerDay ?? 1000;
    const reserved = minuteLimit > 0 && dayLimit > 0
        && await reserveDesktopGenerationRequest(apiKey.keyId, model.modelId, minuteLimit, dayLimit);
    if (!reserved) throw new Error('Configured generation provider quota reached');

    const client = new OpenAI({ apiKey: apiKey.keyValue, baseURL: provider.baseUrl, maxRetries: 0, timeout: 90_000 });
    const params: OpenAI.Chat.ChatCompletionCreateParams = {
        model: model.name,
        messages: [{ role: 'user', content: generatePromptText(content, type, options) }],
        temperature: config.temperature,
        max_tokens: config.max_tokens,
        top_p: config.top_p,
        response_format: { type: type === 'SHORT_SUMMARY' ? 'text' : 'json_object' },
    };
    return { client, params };
};

const generate = async (input: IDesktopGenerationInput) => {
    const { client, params } = await prepareCompletion(input);
    const completion = await client.chat.completions.create({ ...params, stream: false }).catch(() => {
        throw new Error('The configured generation provider did not return a result');
    });
    const body = completion.choices[0]?.message.content?.trim();
    if (!body) throw new Error('The configured generation provider returned an empty result');
    return input.type === 'SHORT_SUMMARY' ? body : JSON.parse(body) as unknown;
};

export const streamDesktopGeneration = async function* (input: Omit<IDesktopGenerationInput, 'ownerId'>) {
    if (typeof input.content !== 'string' || !input.content.trim() || Buffer.byteLength(input.content) > MAX_CONTENT_BYTES) {
        throw new BadRequest('Generation content is empty or exceeds the local size limit');
    }
    const { client, params } = await prepareCompletion(input);
    const stream = await client.chat.completions.create({ ...params, stream: true }).catch(() => {
        throw new ServiceUnavailable('The configured generation provider did not open a stream');
    });
    let hasContent = false;
    for await (const part of stream) {
        const chunk = part.choices[0]?.delta.content;
        if (chunk) {
            hasContent = true;
            yield { status: STATUS_GEN.connected, data: chunk };
        }
    }
    if (!hasContent) throw new ServiceUnavailable('The configured generation provider returned an empty stream');
};

export const startDesktopGeneration = async () => {
    const provider = await startDesktopQueueProvider();
    const jobs = await getQueue();
    await jobs.waitUntilReady();
    const worker = provider.createWorker<IDesktopGenerationInput, unknown>(jobs.name, async job => {
        await job.updateProgress(10);
        const result = await generate(job.data);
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
