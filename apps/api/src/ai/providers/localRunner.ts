import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { wrapLanguageModel, type LanguageModel, type LanguageModelMiddleware } from 'ai';
import { BadRequest } from '@/core/error';
import type { ProviderModel } from '../types';
import type { ModelInput } from './definition';

/** What Ollama, LM Studio and llama.cpp share beyond the OpenAI chat API. Only they use this file. */

export function addressOf({ connectionId, baseUrl }: ModelInput): string {
    if (!baseUrl) throw new BadRequest(`Connection "${connectionId}" needs an address (base URL)`);
    return baseUrl;
}

/** A runner's own API sits at the root; the saved address ends in /v1. */
export const rootOf = (address: string): string => address.replace(/\/+$/, '').replace(/\/v1$/, '');

/** A request that only adds detail: any failure means "not known", never a failed model list. */
export const optional = (request: Promise<unknown>): Promise<unknown> => request.catch(() => undefined);

export const tokenCount = (value: unknown): number | undefined =>
    typeof value === 'number' && value > 0 ? value : undefined;

export const withContextWindow = (model: ProviderModel, contextWindow: number | undefined): ProviderModel =>
    contextWindow ? { ...model, contextWindow } : model;

/**
 * A runner enforces the shape of the reply while writing it, but does not show the schema to the model, which then has
 * to guess what each field is for. So the schema goes into the prompt as well.
 */
const schemaInPrompt: LanguageModelMiddleware = {
    specificationVersion: 'v3',
    transformParams: async ({ params }) => {
        const { responseFormat } = params;
        if (responseFormat?.type !== 'json' || !responseFormat.schema) return params;

        const instructions = `\n\nReply with only JSON that matches this JSON Schema:\n${JSON.stringify(responseFormat.schema)}`;
        const first = params.prompt.findIndex(message => message.role === 'user');
        const prompt = params.prompt.map((message, index) =>
            index === first && message.role === 'user'
                ? { ...message, content: [...message.content, { type: 'text' as const, text: instructions }] }
                : message
        );
        return { ...params, prompt };
    },
};

/** A chat model that may be asked for JSON by schema (`response_format: json_schema`). */
export function createSchemaModel(input: ModelInput, modelId: string): LanguageModel {
    const provider = createOpenAICompatible({
        name: input.connectionId,
        baseURL: addressOf(input),
        apiKey: input.apiKey,
        supportsStructuredOutputs: true,
    });
    return wrapLanguageModel({ model: provider(modelId), middleware: schemaInPrompt });
}
