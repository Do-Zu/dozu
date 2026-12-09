import { generatePromptText, TYPE_PROMPT } from '@/utils/prompt';
import { getSystemDate } from '@/utils/date';
import { HTTP_STATUS } from '@/constants/index.constant';
import { IConfigParamLLM, IGenerateOptions } from '@/dtos/generate/models/GenerateContentRequestInterface';
import { llmClient, ProviderError, StructuredOutputError, type LlmClient } from '@/ai';

export interface LocalGenerationInput {
    jobId: string;
    content: string;
    type: TYPE_PROMPT;
    config: IConfigParamLLM;
    options?: IGenerateOptions;
}

export interface LocalGenerationResult {
    jobId: string;
    data: unknown;
    rawText: string;
    timestamp: Date | string;
}

/** An LLM provider failure, carrying the provider's HTTP status. */
export class LocalGenerationError extends Error {
    constructor(
        message: string,
        public readonly statusCode: number
    ) {
        super(message);
        this.name = 'LocalGenerationError';
    }
}

/**
 * Generates content in this process by asking the Learner's Provider (ADR 0003). Replaces the AWS Lambda
 * offload: the Local Service runs the work itself (ADR 0001). The reply is validated against the schema of the
 * type, so what a job stores is what the web client can read; a reply that never matches fails the job and the
 * queue retries it.
 */
export async function generateContentLocally(
    input: LocalGenerationInput,
    client: LlmClient = llmClient
): Promise<LocalGenerationResult> {
    const { jobId, content, type, config, options } = input;

    if (!jobId || !content || !type || !config) {
        throw new LocalGenerationError('Missing required parameters', HTTP_STATUS.BAD_REQUEST);
    }

    try {
        const { data, rawText } = await client.generate(type, generatePromptText(content, type, options), {
            temperature: config.temperature,
            topP: config.top_p,
            maxOutputTokens: config.max_tokens,
            selection: options?.model,
        });
        return { jobId, data, rawText, timestamp: getSystemDate() };
    } catch (error) {
        if (error instanceof LocalGenerationError) throw error;
        if (error instanceof ProviderError) throw new LocalGenerationError(error.message, error.providerStatus);
        if (error instanceof StructuredOutputError) {
            throw new LocalGenerationError(error.message, HTTP_STATUS.INTERNAL_SERVER);
        }
        const status = (error as { statusCode?: number })?.statusCode;
        throw new LocalGenerationError(
            error instanceof Error ? error.message : 'Failed to generate content',
            status ?? HTTP_STATUS.INTERNAL_SERVER
        );
    }
}
