import { generateText, NoObjectGeneratedError, Output, type LanguageModel, type ModelMessage } from 'ai';
import { z } from 'zod/v4';
import { StructuredOutputError } from './errors';
import type { StructuredSpec } from './schemas';
import type { ModelCapabilities } from './types';

/** What one call may set. Anything left out is not sent, so a model that rejects a parameter never sees it. */
export interface CallOptions {
    system?: string;
    temperature?: number;
    topP?: number;
    maxOutputTokens?: number;
    abortSignal?: AbortSignal;
    /** How often the SDK retries a request that failed in a way worth retrying (429, 5xx). Default 2. */
    maxRetries?: number;
}

/**
 * A check of the caller on a reply that already matches the schema. It returns the problems it found, written for the
 * model to read; none means the reply is good. Its problems take part in the one repair attempt.
 */
export type ReplyCheck = (data: unknown) => string[];

export interface StructuredResult {
    data: unknown;
    rawText: string;
}

/** Pulls the first JSON value out of a reply that may have a code fence or chatter around it. */
export function extractJson(text: string): { ok: true; value: unknown } | { ok: false } {
    const trimmed = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).trim();
    const candidates = [trimmed];

    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) candidates.push(fenced[1].trim());

    const balanced = firstBalancedJson(trimmed);
    if (balanced) candidates.push(balanced);

    for (const candidate of candidates) {
        try {
            return { ok: true, value: JSON.parse(candidate) };
        } catch {
            // try the next way of reading it
        }
    }
    return { ok: false };
}

function firstBalancedJson(text: string): string | undefined {
    const start = text.search(/[[{]/);
    if (start === -1) return undefined;

    let depth = 0;
    let inString = false;
    for (let i = start; i < text.length; i++) {
        const char = text[i];
        if (inString) {
            if (char === '\\') i++;
            else if (char === '"') inString = false;
        } else if (char === '"') inString = true;
        else if (char === '[' || char === '{') depth++;
        else if (char === ']' || char === '}') {
            depth--;
            if (depth === 0) return text.slice(start, i + 1);
        }
    }
    return undefined;
}

export const describeIssues = (error: z.ZodError): string[] =>
    error.issues.map(issue => `${issue.path.join('.') || '(root)'}: ${issue.message}`);

const schemaInstructions = (spec: StructuredSpec): string =>
    [
        '',
        '# OUTPUT FORMAT (strict)',
        'Reply with only JSON that matches this JSON Schema. No code fences, no text before or after it.',
        JSON.stringify(z.toJSONSchema(spec.schema)),
    ].join('\n');

const repairInstructions = (issues: string[]): string =>
    [
        'Your previous reply did not match the required format:',
        ...issues.slice(0, 10).map(issue => `- ${issue}`),
        'Reply again with only the corrected JSON.',
    ].join('\n');

function outputFor(strategy: ModelCapabilities['structured'], spec: StructuredSpec) {
    if (strategy === 'schema') {
        return spec.root === 'array'
            ? Output.array({ element: spec.element as never })
            : Output.object({ schema: spec.schema as never });
    }
    if (strategy === 'json') return Output.json();
    return undefined;
}

/**
 * Asks the model for a reply that matches `spec` and returns it validated. How the schema reaches the model depends
 * on the strategy (see StructuredStrategy); in every case the reply is checked here, and a reply that fails the check
 * is sent back once with the problems listed. A `check` of the caller counts as part of the check: its problems are
 * sent back the same way, so a request never costs more than two replies. A Provider failure is not retried here: it
 * is thrown as it is.
 */
export async function generateStructured(args: {
    model: LanguageModel;
    capabilities: ModelCapabilities;
    spec: StructuredSpec;
    prompt: string;
    options?: CallOptions;
    check?: ReplyCheck;
}): Promise<StructuredResult> {
    const { model, capabilities, spec, prompt, options = {}, check } = args;
    const { structured: strategy } = capabilities;

    const firstPrompt = strategy === 'schema' ? prompt : prompt + '\n' + schemaInstructions(spec);
    const messages: ModelMessage[] = [{ role: 'user', content: firstPrompt }];

    let rawText = '';
    let issues: string[] = [];

    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const result = await generateText({
                model,
                messages,
                output: outputFor(strategy, spec),
                system: options.system,
                temperature: options.temperature,
                topP: options.topP,
                maxOutputTokens: options.maxOutputTokens ?? capabilities.maxOutputTokens,
                abortSignal: options.abortSignal,
                maxRetries: options.maxRetries ?? 2,
            });
            rawText = result.text;

            if (strategy === 'schema') {
                issues = check?.(result.output) ?? [];
                if (issues.length === 0) return { data: result.output, rawText };
            } else {
                const extracted = extractJson(rawText);
                if (!extracted.ok) {
                    issues = ['The reply is not valid JSON.'];
                } else {
                    const parsed = spec.schema.safeParse(extracted.value);
                    if (!parsed.success) {
                        issues = describeIssues(parsed.error);
                    } else {
                        issues = check?.(parsed.data) ?? [];
                        if (issues.length === 0) return { data: parsed.data, rawText };
                    }
                }
            }
        } catch (error) {
            // With a provider-enforced schema the SDK checks the reply itself and throws; anything else is a real failure.
            if (!NoObjectGeneratedError.isInstance(error)) throw error;
            rawText = error.text ?? '';
            issues = [error.cause instanceof Error ? error.cause.message : error.message];
        }

        messages.push({ role: 'assistant', content: rawText }, { role: 'user', content: repairInstructions(issues) });
    }

    throw new StructuredOutputError(`The model's reply does not match the ${spec.name} format`, rawText, issues);
}
