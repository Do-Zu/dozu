import { ChatCompletionMessageParam } from 'openai/resources/chat';
import { generatePromptText, TYPE_PROMPT } from '../../../../utils/prompt';
import { decompressContent } from '../../../../utils/compress';
import OpenAI, { APIError } from 'openai';
import { IConfigParamLLM, IGenerateOptions } from '@/dtos/generate/models/GenerateContentRequestInterface';
import { HTTP_STATUS, HttpStatusCode } from '../../../../constants/index.constant';
import { getSystemDate } from '@/utils/date';
import { isNilOrEmpty } from '@/utils/common';

interface IError {
    statusCode: number;
    status: string;
    isOperational: boolean;
    message: string;
    stack?: string;
}
class AppError extends Error implements IError {
    public statusCode: number;
    public isOperational: boolean;
    public status: string;

    constructor(message: string, statusCode: number) {
        super(message);

        this.statusCode = statusCode;
        this.isOperational = true;
        this.status = `${statusCode}`.startsWith('4') ? 'fail' : 'error';
    }
}

export const handler = async (event: any) => {
    try {
        console.log({ event });

        if (!event || !event.data) {
            throw new AppError('Missing event data structure', HTTP_STATUS.BAD_REQUEST);
        }

        const {
            jobId,
            content,
            type,
            model,
            apiKey,
            options,
            providerBaseUrl,
            isRawText = false,
            config,
        } = event.data;

        if (!jobId || !content || !type || !model || !apiKey || !providerBaseUrl || !config) {
            throw new AppError('Missing required parameters', HTTP_STATUS.BAD_REQUEST);
        }

        console.log({ model });

        const contentDecompressed = isRawText ? content : decompressContent(content);

        console.log({ jobId, type, config });

        //generate content
        const result = await generateContent(
            contentDecompressed,
            type,
            apiKey,
            providerBaseUrl,
            model,
            config,
            options
        );

        return {
            statusCode: 200,
            body: JSON.stringify({
                message: 'Job processed',
                jobId,
                type,
                result,
            }),
        };
    } catch (error) {
        console.error('Lambda handler error:', error);

        const errorMessage = error instanceof Error ? error.message : String(error);

        // Extract status code from error or default to 500
        let errorStatusCode = HTTP_STATUS.INTERNAL_SERVER;

        if (error instanceof AppError) {
            errorStatusCode = error.statusCode as HttpStatusCode;
        } else if (error instanceof Error && error && typeof error === 'object' && 'status' in error) {
            const errorStatus = error?.status as HttpStatusCode;
            errorStatusCode = errorStatus;
        }

        const errorData = {
            message: 'Failed to process job',
            error: errorMessage,
            errorType: error instanceof Error ? error.name : 'UnknownError',
            status: 'error',
            timestamp: getSystemDate(),
            code: errorStatusCode,
        };

        return {
            statusCode: errorStatusCode,
            body: JSON.stringify(errorData),
        };
    }
};

// Generate content using OpenAI
async function generateContent(
    content: string,
    type: TYPE_PROMPT,
    apiKey: string,
    baseURL: string,
    model: string,
    config: IConfigParamLLM,
    options?: IGenerateOptions
) {
    console.log(`Starting content generation with type: ${type}`);

    try {
        // Initialize OpenAI with proper credentials from parameters
        const openai = new OpenAI({
            apiKey: apiKey,
            baseURL: baseURL,
        });

        console.log('OpenAI client initialized');

        // Generate the appropriate prompt for the requested content type
        const prompt = generatePromptText(content, type, options);

        console.log(`Generated prompt`);

        // Set up messages for the chat completion
        const messages: ChatCompletionMessageParam[] = [
            {
                role: 'system',
                content: 'You are a helpful assistant that generates educational content in valid JSON format.',
            },
            {
                role: 'user',
                content: prompt,
            },
        ];

        console.log('Creating OpenAI completion...');

        // Create a non-streaming chat completion
        const completion = await openai.chat.completions.create({
            model,
            messages: messages,
            stream: false,
            temperature: config.temperature,
            max_tokens: config.max_tokens,
            top_p: config.top_p,
            response_format: {
                type: 'json_object',
            },
        });

        console.log('Completion received, processing response...');

        const responseContent = completion.choices?.[0]?.message?.content;

        if (isNilOrEmpty(responseContent?.trim())) {
            console.warn('Warning: Received empty content from OpenAI');

            return {
                data: [],
                rawText: '',
                timestamp: getSystemDate(),
            };
        }

        // Parse the generated content directly as JSON
        try {
            const jsonData = JSON.parse(responseContent!);

            console.log(`Successfully parsed JSON data`);

            return {
                data: jsonData,
                rawText: responseContent,
                timestamp: getSystemDate(),
            };
        } catch (parseError) {
            console.error('Error parsing response as JSON:', parseError);

            // Return the raw text and error information if parsing fails
            return {
                data: [],
                rawText: responseContent,
                error: 'Failed to parse LLM response as JSON',
                timestamp: getSystemDate(),
            };
        }
    } catch (error) {
        console.error('OpenAI API error:', error);

        let statusCode = HTTP_STATUS.INTERNAL_SERVER;
        let message = 'Failed to generate content';

        if (error instanceof APIError) {
            statusCode = error.status;
            message = error.message;
        } else if (error instanceof Error) {
            message = error.message;
            if (error && typeof error === 'object' && 'status' in error) {
                const errorStatus = error?.status as HttpStatusCode;

                statusCode = errorStatus;
            }
        } else if (error && typeof error === 'object') {
            if ('status' in error) {
                statusCode = error?.status as HttpStatusCode;
            }
            if ('message' in error) {
                message = String(error.message);
            }
        }

        throw new AppError(message, statusCode ?? HTTP_STATUS.INTERNAL_SERVER);
    }
}
