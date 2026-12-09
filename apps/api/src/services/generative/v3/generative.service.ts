/* eslint-disable no-unused-vars */
import { jobQueue, type JobQueue } from '@/libs/queue';
import { BaseGenerativeService } from '../base/base.abstract';
import { convertJsonToArray, generatePromptText, TYPE_PROMPT } from '@/utils/prompt';
import { v4 as uuidv4 } from 'uuid';
import logger from '@/utils/logger';
import { generateContentLocally } from '../local/localGeneration.service';
import { generationJobStore as defaultGenerationJobStore, type GenerationJobStore } from './generationJobStore.provider';
import { sseManager } from '@/services/sse/sse.service';
import { BadRequest, InternalServerError, ServiceUnavailable } from '@/core/error';

// Types and Interfaces
import {
    GenerateContentRequestInterface,
    GenerateContentResponseInterface,
    JobStatusResponseInterface,
} from '@/dtos/generate';
import { ContentGenerationJobDataInterface } from './types';
import { STATUS_GEN } from '../utils/constant';
import { HTTP_STATUS } from '@/constants/index.constant';
import { isEmpty, isNilOrEmpty, lowercase, safeDestructure } from '@/utils/common';
import { ResponseFormatJSONObject, ResponseFormatJSONSchema, ResponseFormatText } from 'openai/resources/shared';
import { IGenerateOptions } from '@/dtos/generate/models/GenerateContentRequestInterface';
import { DIFFICULTY, JOB_NAME, WORKER_NAME } from '../constants/constant';

/**
 * Main generative service implementation
 *
 * This service handles:
 * 1. Content generation requests via LLMs
 * 2. Running each generation as a background job on the JobQueue seam (pg-boss on the app database: PGlite in the Desktop App, Postgres in the Website)
 * 3. Keeping job status and result in a GenerationJobStore, so polling works and a job survives a restart
 * 4. Output streaming via SSE, including catch-up for a client that connects after the job finished
 *
 * No transaction is open while the LLM runs (ADR 0008): the store is written before and after the call, never around it.
 */

export interface IStreamGenerateOptions {
    response_format?: ResponseFormatJSONObject | ResponseFormatJSONSchema | ResponseFormatText | undefined;
}

export class GenerativeService extends BaseGenerativeService {
    private readonly TYPE_PROMPT_MAPPING: Record<string, TYPE_PROMPT> = {
        flashcard: 'FLASH_CARD',
        quiz: 'QUIZ',
        mindmap: 'MIND_MAP',
        feynman_review: 'FEYNMAN_REVIEW',
        feynman_question: 'FEYNMAN_QUESTION',
        short_summary: 'SHORT_SUMMARY',
        multi_node_flashcard: 'MULTI_NODE_FLASHCARD',
    };

    private readonly MAX_JOB_RETRIES: number = 3;
    private readonly DEFAULT_MAX_TOKEN_CONFIG = 8000;
    private readonly DEFAULT_TEMP = 0.2;
    private readonly CLIENT_WAIT_TIMEOUT = 60 * 10; // 10 minutes max wait for client connection
    private readonly DEFAULT_MAX_TOKEN_MODEL = 120000;

    private readonly CONFIG_PARAM_LLM_FOR_DIFFICULTY = {
        EASY: {
            temperature: 0.3,
            top_p: 0.5,
            max_tokens: this.DEFAULT_MAX_TOKEN_MODEL,
        },
        MEDIUM: {
            temperature: 0.6,
            top_p: 0.6,
            max_tokens: this.DEFAULT_MAX_TOKEN_MODEL,
        },
        HARD: {
            temperature: 0.9,
            top_p: 0.7,
            max_tokens: this.DEFAULT_MAX_TOKEN_MODEL,
        },
    };

    private readonly retryBackoffMs: number;

    constructor(
        private readonly queue: JobQueue = jobQueue,
        options: { jobStore?: GenerationJobStore; retryBackoffMs?: number } = {}
    ) {
        super();
        this.store = options.jobStore ?? defaultGenerationJobStore;
        this.retryBackoffMs = options.retryBackoffMs ?? 5000;

        this.queue.work(WORKER_NAME, this.processor.bind(this), { concurrency: 2 });
        this.queue.onSettled(WORKER_NAME, (id, outcome) => {
            void this.onJobSettled(id, outcome);
        });
        // A client that connects after the job finished (or after a restart) still gets its answer.
        sseManager.setOnClientConnectCallback?.(jobId => this.deliverIfFinished(jobId));
    }

    private readonly store: GenerationJobStore;

    private async onJobSettled(
        jobId: string,
        outcome: { state: 'succeeded'; result: unknown } | { state: 'failed'; error: string }
    ): Promise<void> {
        try {
            if (outcome.state === 'failed') {
                logger.error(`Job ${jobId} failed: ${outcome.error}`, { jobId });
                await this.store.markFailed(jobId, outcome.error);
            }
            await this.deliverIfFinished(jobId);
        } catch (err) {
            logger.error(`Could not settle job ${jobId}: ${(err as Error).message}`);
        }
    }

    /**
     * Notify client of job failure via SSE
     */
    private notifyClientOfFailure(jobId: string | undefined, error: Error): void {
        if (!jobId) return;

        if (sseManager.isClientConnected(jobId)) {
            const clientError = {
                message: 'An error occurred while processing your request',
                errorType: error.name || 'ProcessingError',
                statusCode: HTTP_STATUS.INTERNAL_SERVER,
                errorDetails: error.message,
                status: STATUS_GEN.error,
            };

            sseManager.sendEvent(jobId, clientError, true);
        }
    }

    /**
     * Job handler. Runs on the queue's worker, possibly after a restart, so everything it needs is in the payload
     * except the provider connection, which is read now (the API key is never written to the queue).
     */
    private async processor(
        payload: ContentGenerationJobDataInterface,
        ctx: { jobId: string; attempt: number }
    ): Promise<{ jobId: string }> {
        const { jobId } = safeDestructure(payload);

        if (!payload?.content || !jobId) {
            throw new ServiceUnavailable('Processor received invalid data!');
        }

        await this.store.markRunning(jobId, ctx.attempt);

        try {
            const result = await generateContentLocally({
                ...payload,
                model: this.getModel(),
                apiKey: this.getApiKey(),
                providerBaseUrl: this.getProviderBaseUrl(),
            } as never);

            if (!result) {
                throw new ServiceUnavailable();
            }

            await this.updateStatusLLMRateLimit();
            await this.store.markSucceeded(jobId, result.data);
            return { jobId };
        } catch (error) {
            if ((error as { statusCode?: number })?.statusCode === HTTP_STATUS.RATE_LIMIT) {
                await this.handleRateLimitAndSwitchModel();
            }
            throw error;
        }
    }

    /**
     * Send a finished job's outcome to its SSE client if one is connected.
     * Returns whether anything was sent.
     */
    public async deliverIfFinished(jobId: string): Promise<boolean> {
        try {
            if (!sseManager.isClientConnected(jobId)) return false;

            const record = await this.store.get(jobId);
            if (!record) return false;

            if (record.state === 'succeeded') {
                sseManager.sendEvent(
                    jobId,
                    { ...(record.result as object), type: record.type, statusCode: HTTP_STATUS.OK },
                    false
                );
                logger.info(`SSE result delivered for job ${jobId}`);
                return true;
            }

            if (record.state === 'failed') {
                this.notifyClientOfFailure(jobId, new Error(record.error));
                return true;
            }

            return false;
        } catch (err) {
            logger.error(`Error delivering result for job ${jobId}: ${(err as Error).message}`);
            return false;
        }
    }

    private mapRequestType(input: string): TYPE_PROMPT {
        const key = lowercase(input);
        return this.TYPE_PROMPT_MAPPING[key];
    }

    private mapConfigLLM(options?: IGenerateOptions) {
        const { difficulty } = safeDestructure(options?.commonGenerateOptions, {
            difficulty: DIFFICULTY.EASY,
        });

        const config =
            this.CONFIG_PARAM_LLM_FOR_DIFFICULTY[
                difficulty.toUpperCase() as keyof typeof this.CONFIG_PARAM_LLM_FOR_DIFFICULTY
            ];

        if (isEmpty(config)) return this.CONFIG_PARAM_LLM_FOR_DIFFICULTY[DIFFICULTY.EASY];

        return config;
    }

    /**
     * Register a content generation request
     * This is the main entry point for content generation
     */
    public override async registerGenerateContentByLLM(
        requestData: GenerateContentRequestInterface
    ): Promise<GenerateContentResponseInterface> {
        const { content, type, options } = requestData;

        // Generate unique ID for job tracking
        const jobId = uuidv4();

        // Map request type to prompt type
        const typeSending: TYPE_PROMPT = this.mapRequestType(type);

        const config = this.mapConfigLLM(options);

        // Create job data
        const dataSend: ContentGenerationJobDataInterface = {
            jobId,
            content,
            queue_name: WORKER_NAME,
            job_name: JOB_NAME,
            type: typeSending,
            options,
            config,
        };

        try {
            await this.store.create(jobId, typeSending);
            await this.queue.enqueue(WORKER_NAME, dataSend, {
                id: jobId,
                retries: this.MAX_JOB_RETRIES,
                backoffMs: this.retryBackoffMs,
            });
        } catch (error) {
            logger.error(`Error adding job to queue: ${error instanceof Error ? error.message : String(error)}`);
            throw new InternalServerError('Server Busy');
        }

        return { jobId, timestamp: new Date().toISOString(), status: STATUS_GEN.register };
    }

    /**
     * Generate content using LLM in background
     */
    protected override async generateContentByLLMBackGround(content: string): Promise<{
        data: unknown[];
        text: string;
        status: string;
    }> {
        // Generate prompt for flashcard creation
        const prompt = generatePromptText(content, 'FLASH_CARD');

        // Use retries for more robust generation
        const fullContent = await this.generateWithRetries(prompt, {
            temperature: this.DEFAULT_TEMP,
            maxTokens: this.DEFAULT_MAX_TOKEN_CONFIG,
        });

        // Parse output and return formatted result
        const data = convertJsonToArray(fullContent || '[]');

        return {
            data,
            text: fullContent,
            status: STATUS_GEN.completed,
        };
    }

    public async *streamGenerateContent(payload: GenerateContentRequestInterface) {
        const { content, type } = payload;

        const key = lowercase(type);

        const promptType = this.TYPE_PROMPT_MAPPING[key];

        const prompt = generatePromptText(content, promptType);
        const response_format = this.getResponseFormatForGenerationType(type);

        if (isNilOrEmpty(prompt)) {
            throw new BadRequest('Prompt Invalid');
        }

        for await (const chunk of this.getLLMProvider().handleProcessStreamContent(prompt, { response_format })) {
            yield { status: 'connected', data: chunk };
        }
    }

    /**
     * Get job status and results
     */
    public async getJobStatus(jobId: string, _type: TYPE_PROMPT): Promise<JobStatusResponseInterface> {
        const job = await this.store.get(jobId);

        if (!job) {
            throw new BadRequest('Job not found');
        }

        if (job.state === 'succeeded') {
            return { jobId, status: STATUS_GEN.completed as 'completed', data: job.result as never };
        }

        return {
            jobId,
            jobIndex: jobId,
            status: this.mapJobStateToStatus(job.state) as 'register' | 'success' | 'completed' | 'fallback' | 'fail',
            data: [],
        };
    }

    /**
     * Map job state to custom status
     */
    private mapJobStateToStatus(state: string): string {
        switch (state) {
            case 'queued':
                return STATUS_GEN.register;
            case 'running':
                return STATUS_GEN.success;
            case 'succeeded':
                return STATUS_GEN.completed;
            case 'failed':
                return STATUS_GEN.error;
            default:
                return STATUS_GEN.register;
        }
    }

    private getResponseFormatForGenerationType(
        type: string
    ): ResponseFormatText | ResponseFormatJSONSchema | ResponseFormatJSONObject | undefined {
        switch (type) {
            case 'short_summary': {
                return { type: 'text' };
            }
            default: {
                return { type: 'json_object' };
            }
        }
    }
}

export const generativeService = new GenerativeService();
