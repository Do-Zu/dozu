import { APICallError, generateText, RetryError, streamText } from 'ai';
import type { TYPE_PROMPT } from '@/utils/prompt';
import { ProviderError, StructuredOutputError } from './errors';
import { structuredSpecFor } from './schemas';
import {
    describeIssues,
    extractJson,
    generateStructured,
    type CallOptions,
    type ReplyCheck,
    type StructuredResult,
} from './structured';
import type { ModelSelection, ProviderResolver } from './types';

export interface GenerateRequest extends CallOptions {
    /** The Learner's choice of model. Leave out to use their default. */
    selection?: ModelSelection;
    /**
     * `generate` only: a check of the caller on the reply, applied once the reply matches the schema. Its problems go
     * into the existing single repair attempt, so the request costs two replies at most. Ignored by a type without a
     * schema, and by `stream`.
     */
    check?: ReplyCheck;
    /**
     * `stream` only: how much a model thinks before it writes. Sent only to a Provider that takes the option
     * (`capabilities.reasoningEffort`); for any other it is left out, because a Provider may refuse an option it does not know.
     */
    reasoningEffort?: 'low';
}

/**
 * The one door every AI feature goes through. It knows the generation types, not any Provider: which Provider and
 * model answer comes from the resolver (the Learner's Provider Connection, ADR 0003).
 */
export interface LlmClient {
    /** One reply, validated against the schema of `type` (plain text for the summary). */
    generate(type: TYPE_PROMPT, prompt: string, request?: GenerateRequest): Promise<StructuredResult>;
    /** The reply as it is written, in text deltas. The whole text is validated once it is complete. */
    stream(type: TYPE_PROMPT, prompt: string, request?: GenerateRequest): AsyncGenerator<string, void, unknown>;
}

export const DEFAULT_SYSTEM_PROMPT = [
    'You are an expert at creating educational content from academic content.',
    'Do not output any code fences, including ```markdown, ```json, ```text, or any variant.',
    'Always follow the format instructions in the user prompt literally.',
].join(' ');

/** A failed request becomes a ProviderError that keeps the HTTP status; everything else passes through. */
export function toProviderError(error: unknown): unknown {
    const cause = RetryError.isInstance(error) ? error.lastError : error;
    if (APICallError.isInstance(cause)) return new ProviderError(cause.message, cause.statusCode ?? 502);
    return RetryError.isInstance(error) ? cause : error;
}

export function createLlmClient(deps: { resolver: ProviderResolver; maxRetries?: number }): LlmClient {
    const { resolver, maxRetries } = deps;

    const callOptions = (request: GenerateRequest, ceiling: number | undefined): CallOptions => ({
        system: request.system ?? DEFAULT_SYSTEM_PROMPT,
        temperature: request.temperature,
        topP: request.topP,
        // A model cannot give more than its ceiling, and a Provider rejects a request that asks for more.
        maxOutputTokens: ceiling === undefined ? request.maxOutputTokens : Math.min(request.maxOutputTokens ?? ceiling, ceiling),
        abortSignal: request.abortSignal,
        maxRetries: request.maxRetries ?? maxRetries,
    });

    return {
        async generate(type, prompt, request = {}) {
            const { model, capabilities } = await resolver.resolve(request.selection);
            const options = callOptions(request, capabilities.maxOutputTokens);
            const spec = structuredSpecFor(type);

            try {
                if (spec) return await generateStructured({ model, capabilities, spec, prompt, options, check: request.check });
                const result = await generateText({ model, prompt, ...options });
                return { data: result.text, rawText: result.text };
            } catch (error) {
                throw toProviderError(error);
            }
        },

        async *stream(type, prompt, request = {}) {
            const { model, capabilities } = await resolver.resolve(request.selection);
            const options = callOptions(request, capabilities.maxOutputTokens);
            const spec = structuredSpecFor(type);

            // Streamed as plain text on purpose: the prompt describes the format, so the text on the wire is the
            // text the web client parses. The schema is applied to the whole text below.
            const providerOptions = request.reasoningEffort && capabilities.reasoningEffort ? { openai: { reasoningEffort: request.reasoningEffort } } : undefined;
            const result = streamText({ model, prompt, ...options, providerOptions, onError: () => undefined });

            let text = '';
            try {
                for await (const part of result.fullStream) {
                    if (part.type === 'text-delta') {
                        text += part.text;
                        yield part.text;
                    } else if (part.type === 'error') {
                        throw part.error;
                    } else if (part.type === 'abort') {
                        return;
                    }
                }
            } catch (error) {
                if (request.abortSignal?.aborted) return;
                throw toProviderError(error);
            }

            if (!spec || request.abortSignal?.aborted) return;
            const extracted = extractJson(text);
            const parsed = extracted.ok ? spec.schema.safeParse(extracted.value) : undefined;
            if (parsed?.success) return;

            const issues = parsed ? describeIssues(parsed.error) : ['The reply is not valid JSON.'];
            throw new StructuredOutputError(`The model's reply does not match the ${spec.name} format`, text, issues);
        },
    };
}
