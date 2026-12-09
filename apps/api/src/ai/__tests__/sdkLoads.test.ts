/* eslint-disable no-undef */
import { generateText, streamText, Output } from 'ai';
import { MockLanguageModelV3, simulateReadableStream } from 'ai/test';
import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { z } from 'zod/v4';

describe('the AI SDK packages load in the CommonJS API', () => {
    it('exposes every provider factory and the test doubles', () => {
        for (const factory of [
            createOpenAI,
            createAnthropic,
            createGoogleGenerativeAI,
            createOpenAICompatible,
            createOpenRouter,
        ]) {
            expect(typeof factory).toBe('function');
        }
        expect(typeof Output.object).toBe('function');
        expect(typeof Output.array).toBe('function');
        expect(typeof simulateReadableStream).toBe('function');
    });

    it('generates text and a typed object from a mock language model', async () => {
        const model = new MockLanguageModelV3({
            doGenerate: async () =>
                ({
                    content: [{ type: 'text', text: '{"q":"a"}' }],
                    finishReason: { unified: 'stop', raw: 'stop' },
                    usage: { inputTokens: { total: 1 }, outputTokens: { total: 1 } },
                    warnings: [],
                }) as never,
        });
        const text = await generateText({ model, prompt: 'hi' });
        expect(text.text).toBe('{"q":"a"}');
        const object = await generateText({
            model,
            prompt: 'hi',
            output: Output.object({ schema: z.object({ q: z.string() }) }),
        });
        expect(object.output).toEqual({ q: 'a' });
        expect(typeof streamText).toBe('function');
    });
});
