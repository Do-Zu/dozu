import OpenAI, { APIError } from 'openai';
import type { ChatCompletionMessageParam } from 'openai/resources/chat';
import { generatePromptText, TYPE_PROMPT } from '@/utils/prompt';
import { getSystemDate } from '@/utils/date';
import { isNilOrEmpty } from '@/utils/common';
import { HTTP_STATUS } from '@/constants/index.constant';
import { IConfigParamLLM, IGenerateOptions } from '@/dtos/generate/models/GenerateContentRequestInterface';

export interface LocalGenerationInput {
    jobId: string;
    content: string;
    type: TYPE_PROMPT;
    model: string;
    apiKey: string;
    providerBaseUrl: string;
    config: IConfigParamLLM;
    options?: IGenerateOptions;
}

export interface LocalGenerationResult {
    jobId: string;
    data: unknown;
    rawText: string;
    error?: string;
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
 * Generates content in this process by calling the configured LLM provider. Replaces the AWS Lambda
 * offload: the Local Service runs the work itself (ADR 0001).
 */
export async function generateContentLocally(input: LocalGenerationInput): Promise<LocalGenerationResult> {
    const { jobId, content, type, model, apiKey, providerBaseUrl, config, options } = input;

    if (!jobId || !content || !type || !model || !apiKey || !providerBaseUrl || !config) {
        throw new LocalGenerationError('Missing required parameters', HTTP_STATUS.BAD_REQUEST);
    }

    try {
        const openai = new OpenAI({ apiKey, baseURL: providerBaseUrl });
        const messages: ChatCompletionMessageParam[] = [
            {
                role: 'system',
                content: 'You are a helpful assistant that generates educational content in valid JSON format.',
            },
            { role: 'user', content: generatePromptText(content, type, options) },
        ];

        const completion = await openai.chat.completions.create({
            model,
            messages,
            stream: false,
            temperature: config.temperature,
            max_tokens: config.max_tokens,
            top_p: config.top_p,
            response_format: { type: 'json_object' },
        });

        const responseContent = completion.choices?.[0]?.message?.content;
        if (isNilOrEmpty(responseContent?.trim())) {
            return { jobId, data: [], rawText: '', timestamp: getSystemDate() };
        }

        try {
            return { jobId, data: JSON.parse(responseContent!), rawText: responseContent!, timestamp: getSystemDate() };
        } catch {
            return {
                jobId,
                data: [],
                rawText: responseContent!,
                error: 'Failed to parse LLM response as JSON',
                timestamp: getSystemDate(),
            };
        }
    } catch (error) {
        if (error instanceof LocalGenerationError) throw error;
        const status = error instanceof APIError ? error.status : (error as { status?: number })?.status;
        throw new LocalGenerationError(
            error instanceof Error ? error.message : 'Failed to generate content',
            status ?? HTTP_STATUS.INTERNAL_SERVER
        );
    }
}
