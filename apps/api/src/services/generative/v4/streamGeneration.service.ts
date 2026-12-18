import { llmClient, parseModelSelection, type LlmClient } from '@/ai';
import { BadRequest } from '@/core/error';
import { IGenerateOptions } from '@/dtos/generate/models/GenerateContentRequestInterface';
import { DEFAULT_MAX_ITEM_GEN, generatePromptText, promptTypeFor } from '@/utils/prompt';
import { DIFFICULTY } from '../constants/constant';

export interface StreamGenerationRequest {
    content: string;
    type: string;
    options?: IGenerateOptions;
}

const SAMPLING_BY_DIFFICULTY = {
    EASY: { temperature: 0.3, topP: 0.5 },
    MEDIUM: { temperature: 0.6, topP: 0.6 },
    HARD: { temperature: 0.9, topP: 0.7 },
} as const;

const samplingFor = (options?: IGenerateOptions) => {
    const difficulty = (options?.commonGenerateOptions?.difficulty ?? DIFFICULTY.EASY).toUpperCase();
    return SAMPLING_BY_DIFFICULTY[difficulty as keyof typeof SAMPLING_BY_DIFFICULTY] ?? SAMPLING_BY_DIFFICULTY.EASY;
};

/**
 * Streams generated content from the Learner's Provider to the UI, and nothing else: no queue, no job store, no
 * cache, no SSE registry. The text is not kept; if the UI goes away the Provider call is aborted. Whether the whole
 * reply matches the schema of its type is checked by the LlmClient once the stream is complete.
 */
export function createStreamGenerationService(llm: LlmClient = llmClient) {
    return {
        /**
         * Validates the request now, so a bad one fails before any stream starts, then returns the text deltas.
         */
        start(request: StreamGenerationRequest, abortSignal?: AbortSignal): AsyncGenerator<string, void, unknown> {
            const { content, type, options } = request;

            if (!content) throw new BadRequest('Content is required');
            const promptType = promptTypeFor(type);
            if (!promptType) throw new BadRequest(`Unsupported type "${type}"`);
            if ((options?.commonGenerateOptions?.numberOfItem ?? 0) > DEFAULT_MAX_ITEM_GEN) {
                throw new BadRequest('Amount Item Request Over');
            }
            const selection = parseModelSelection(options?.model);

            return llm.stream(promptType, generatePromptText(content, promptType, options), {
                ...samplingFor(options),
                abortSignal,
                selection,
                // The Provider may bill every request (API key, ChatGPT or Copilot plan): a failure is shown once and
                // the Learner decides whether to run it again. The AI SDK would otherwise ask up to 3 times.
                maxRetries: 0,
            });
        },
    };
}

export const streamGenerationService = createStreamGenerationService();
