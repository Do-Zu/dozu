/* eslint-disable no-unused-vars */
import { jobQueue, type JobQueue } from '@/libs/queue';
import { BaseGenerativeService } from '../base/base.abstract';
import { convertJsonToArray, generatePromptText, TYPE_PROMPT } from '@/utils/prompt';
import { v4 as uuidv4 } from 'uuid';
import logger from '@/utils/logger';
import { generateContentLocally } from '../local/localGeneration.service';
import { sseManager } from '@/services/sse/sse.service';
import { BadRequest, InternalServerError, PayloadTooLarge, ServiceUnavailable } from '@/core/error';

// Types and Interfaces
import {
    GenerateContentRequestInterface,
    GenerateContentResponseInterface,
    JobStatusResponseInterface,
} from '@/dtos/generate';
import { ContentGenerationJobDataInterface, IJobPushQueue } from './types';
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
 * 2. Job queueing and processing through the JobQueue seam (in-memory today, pg-boss in #71)
 * 3. Output streaming via SSE
 * 4. Running generation in this process (no AWS Lambda offload)
 * 5. Handing results to the SSE client, or keeping them on the finished job for polling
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

    constructor(private readonly queue: JobQueue = jobQueue) {
        super();

        this.queue.work(WORKER_NAME, this.processor.bind(this), { concurrency: 2 });
        this.queue.onSettled(WORKER_NAME, (id, outcome) => {
            if (outcome.state === 'succeeded') {
                void this.deliverResult(id, outcome.result as IJobPushQueue);
            } else {
                logger.error(`Job ${id} failed: ${outcome.error}`, { jobId: id });
                this.notifyClientOfFailure(id, new Error(outcome.error));
            }
        });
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
     * Job handler. The result stays on the finished job so it can be polled
     * (getJobStatus) when no SSE client is connected yet.
     */
    private async processor(payload: IJobPushQueue): Promise<IJobPushQueue> {
        const { jobId, data: dataGenerated } = safeDestructure(payload);

        if (!dataGenerated || !jobId) {
            throw new ServiceUnavailable('Processor received invalid data!');
        }

        return payload;
    }

    /**
     * Send a settled job's result to the SSE client if one is connected.
     */
    private async deliverResult(_queueJobId: string, job: IJobPushQueue): Promise<boolean> {
        const { jobId, type, isError, statusCode, data } = safeDestructure(job);

        try {
            if (!jobId || !sseManager.isClientConnected(jobId)) return false;

            if (isError) {
                logger.error(`Processing error message for job ${jobId}`, { error: data, jobId });
                this.handleProcessorError(
                    new Error((data as { message?: string })?.message || 'An error occurred while processing your request'),
                    jobId
                );
                return false;
            }

            if (statusCode === HTTP_STATUS.RATE_LIMIT) {
                await this.handleRateLimitAndSwitchModel();
            } else {
                await this.updateStatusLLMRateLimit();
            }

            sseManager.sendEvent(jobId, { ...(data as object), type, statusCode }, isError);
            logger.info(`SSE result delivered for job ${jobId}`);
            return true;
        } catch (err) {
            logger.error(`Error delivering result for job ${jobId}: ${(err as Error).message}`);
            return false;
        }
    }

    /**
     * Handle errors in job processor
     */
    private handleProcessorError(error: unknown, jobId: string): void {
        if (error instanceof Error) {
            logger.error(`Error processing job ${jobId}: ${error.message}`, {
                stack: error.stack,
                jobId,
            });

            const clientError = {
                message: 'An error occurred while processing your request',
                errorType: error.name,
                statusCode: HTTP_STATUS.INTERNAL_SERVER,
                errorDetails: error.message,
                status: STATUS_GEN.error,
            };

            // Send error to client if connected
            if (sseManager.isClientConnected(jobId)) {
                sseManager.sendEvent(jobId, clientError, true);
            }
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

        // Generation runs in this process; the result is handed to the local queue.
        return await this.processLocally(dataSend);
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
        const job = await this.queue.status(jobId);

        if (!job) {
            throw new BadRequest('Job not found');
        }

        if (job.state === 'succeeded') {
            const { data } = safeDestructure(job.result as IJobPushQueue);
            return { jobId, status: STATUS_GEN.completed as 'completed', data: data as never };
        }

        return {
            jobId,
            jobIndex: jobId,
            status: this.mapJobStateToStatus(job.state) as 'register' | 'success' | 'completed' | 'fallback' | 'fail',
            data: [],
        };
    }

    private async processLocally(
        dataSend: ContentGenerationJobDataInterface
    ): Promise<GenerateContentResponseInterface> {
        const { type } = dataSend;

        const dataToGenerate = {
            ...dataSend,
            model: this.getModel(),
            apiKey: this.getApiKey(),
            providerBaseUrl: this.getProviderBaseUrl(),
        };

        try {
            const result = await generateContentLocally(dataToGenerate as never);

            if (!result) {
                throw new ServiceUnavailable();
            }

            const { data, jobId } = result;

            //TODO: Check for SSE client connection first or push to queue

            // Check if SSE client is connected before deciding how to handle the result
            // await this.storeDataWithMetadata(data, jobId, type, {
            //     source: 'lambda_sync',
            //     waitingForClient: true,
            // });

            // return {
            //     jobId: jobId,
            //     timestamp: new Date().toISOString(),
            //     status: STATUS_GEN.completed,
            // };

            const dataPushToQueue: IJobPushQueue = { type, jobId, data, isError: false, statusCode: HTTP_STATUS.OK };

            return await this.processWithQueue(WORKER_NAME, dataPushToQueue);
        } catch (error) {
            logger.error(`Local generation failed: ${error instanceof Error ? error.message : String(error)}`);
            return this.handleGenerationError({
                success: false,
                statusCode: (error as { statusCode?: number })?.statusCode ?? 500,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }
    /**
     * Handle generation error cases
     */
    private handleGenerationError(failure: {
        success: boolean;
        statusCode?: number;
        error?: string | unknown;
    }): never {
        if (failure.statusCode === HTTP_STATUS.SERVICE_UNAVAILABLE) {
            throw new ServiceUnavailable('Server is currently overloaded. Please try again later.');
        }

        if (this.isPayloadTooLarge(failure)) {
            throw new PayloadTooLarge(
                `Content too large for processing. Please reduce your content or upgrade your plan.`
            );
        }

        logger.error(`Generation error: ${failure.error || 'Unknown error'}`);

        throw new InternalServerError();
    }

    private isPayloadTooLarge({
        statusCode,
        error,
    }: {
        success: boolean;
        statusCode?: number;
        error?: string | unknown;
    }) {
        if (statusCode === HTTP_STATUS.PAYLOAD_TOO_LARGE) {
            return true;
        }

        if (error && typeof error === 'string' && error.includes('payload is too large')) {
            return true;
        }

        return false;
    }

    /**
     * Hand a generated result to the local queue so it is delivered to the SSE client or kept for polling.
     */
    private async processWithQueue(queueName: string, data: IJobPushQueue): Promise<GenerateContentResponseInterface> {
        const { jobId } = data;

        try {
            await this.queue.enqueue(queueName, data, {
                id: jobId,
                retries: this.MAX_JOB_RETRIES,
                backoffMs: 5000,
            });

            return {
                jobId: jobId,
                timestamp: new Date().toISOString(),
                status: STATUS_GEN.register,
            };
        } catch (error) {
            logger.error(`Error adding job to queue: ${error instanceof Error ? error.message : String(error)}`);
            throw new InternalServerError('Server Busy');
        }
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
