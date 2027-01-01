/* eslint-disable no-undef */
import { APICallError } from 'ai';
import { createLlmClient } from '../llmClient';
import { ProviderError, StructuredOutputError } from '../errors';
import { fakeModel, type FakeModelScript } from '../testing/fakeProvider';
import type { ModelSelection, ProviderResolver, StructuredStrategy } from '../types';

const cards = [{ q: 'What is X?', a: 'Y', type: 'term' }];

function clientFor(script: FakeModelScript, structured: StructuredStrategy = 'prompt', maxOutputTokens?: number, reasoningEffort?: boolean) {
    const model = fakeModel(script);
    const selections: Array<ModelSelection | undefined> = [];
    const resolver: ProviderResolver = {
        listModels: async () => [],
        resolve: async selection => {
            selections.push(selection);
            return {
                model,
                capabilities: { structured, maxOutputTokens, reasoningEffort },
                selection: selection ?? { connectionId: 'default', modelId: 'fake' },
            };
        },
    };
    return { model, selections, client: createLlmClient({ resolver, maxRetries: 0 }) };
}

async function collect(stream: AsyncIterable<string>) {
    const parts: string[] = [];
    for await (const part of stream) parts.push(part);
    return parts;
}

describe('LlmClient.generate', () => {
    it('returns validated data for a structured type', async () => {
        const { client } = clientFor({ replies: [JSON.stringify(cards)] });

        const result = await client.generate('FLASH_CARD', 'make cards');

        expect(result.data).toEqual(cards);
        expect(result.rawText).toBe(JSON.stringify(cards));
    });

    it('returns the plain text of a summary, which has no schema', async () => {
        const { client } = clientFor({ replies: ['<p><strong>Plants</strong></p>'] });

        const result = await client.generate('SHORT_SUMMARY', 'summarise');

        expect(result.data).toBe('<p><strong>Plants</strong></p>');
    });

    it('sends the system prompt and only the sampling settings it is given', async () => {
        const { client, model } = clientFor({ replies: ['[]'] });

        await client.generate('FLASH_CARD', 'p', { system: 'be brief', temperature: 0.6 });

        const call = model.doGenerateCalls[0];
        expect(JSON.stringify(call.prompt)).toContain('be brief');
        expect(call.temperature).toBe(0.6);
        expect(call.topP).toBeUndefined();
    });

    it("uses the Learner's selection when one is given", async () => {
        const { client, selections } = clientFor({ replies: ['[]'] });

        await client.generate('FLASH_CARD', 'p', { selection: { connectionId: 'ollama', modelId: 'llama3' } });
        await client.generate('FLASH_CARD', 'p');

        expect(selections).toEqual([{ connectionId: 'ollama', modelId: 'llama3' }, undefined]);
    });

    it('never asks for more output tokens than the model can give', async () => {
        const { client, model } = clientFor({ replies: ['[]'] }, 'prompt', 1000);

        await client.generate('FLASH_CARD', 'p', { maxOutputTokens: 120000 });
        await client.generate('FLASH_CARD', 'p', { maxOutputTokens: 200 });
        await client.generate('FLASH_CARD', 'p');

        expect(model.doGenerateCalls.map(call => call.maxOutputTokens)).toEqual([1000, 200, 1000]);
    });

    it('passes the requested output tokens on unchanged when the model has no known ceiling', async () => {
        const { client, model } = clientFor({ replies: ['[]'] }); // no ceiling

        await client.generate('FLASH_CARD', 'p', { maxOutputTokens: 120000 });
        await client.generate('FLASH_CARD', 'p');

        expect(model.doGenerateCalls.map(call => call.maxOutputTokens)).toEqual([120000, undefined]);
    });

    it('turns a Provider HTTP failure into a ProviderError that keeps the status', async () => {
        const failure = new APICallError({
            message: 'slow down',
            url: 'http://x',
            requestBodyValues: {},
            statusCode: 429,
        });
        const { client } = clientFor({ replies: [failure as never] });

        await expect(client.generate('FLASH_CARD', 'p')).rejects.toMatchObject({
            name: 'ProviderError',
            message: 'slow down',
            providerStatus: 429,
            statusCode: 429,
        });
        await expect(client.generate('FLASH_CARD', 'p')).rejects.toBeInstanceOf(ProviderError);
    });
});

describe('LlmClient.generate with a check', () => {
    const wrong = [{ q: 'bad', a: 'Y', type: 'term' }];
    const check = (data: unknown) => ((data as typeof cards)[0].q === 'bad' ? ['q must not be bad'] : []);

    it.each(['prompt', 'json', 'schema'] as const)('repairs once on a failed check (%s)', async strategy => {
        const wrap = (value: unknown) => JSON.stringify(strategy === 'schema' ? { elements: value } : value);
        const { client, model } = clientFor({ replies: [wrap(wrong), wrap(cards)] }, strategy);

        const result = await client.generate('FLASH_CARD', 'make cards', { check });

        expect(result.data).toEqual(cards);
        expect(model.doGenerateCalls).toHaveLength(2);
        expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('q must not be bad');
    });

    it('stops at two requests when the repair fails the check too', async () => {
        const { client, model } = clientFor({ replies: [JSON.stringify(wrong)] }, 'schema');

        await expect(client.generate('FLASH_CARD', 'make cards', { check })).rejects.toBeInstanceOf(StructuredOutputError);
        expect(model.doGenerateCalls).toHaveLength(2);
    });

    it('leaves a caller without a check as it was: one request, whatever the reply says', async () => {
        const { client, model } = clientFor({ replies: [JSON.stringify(wrong)] });

        expect((await client.generate('FLASH_CARD', 'make cards')).data).toEqual(wrong);
        expect(model.doGenerateCalls).toHaveLength(1);
    });
});

describe('LlmClient.stream', () => {
    it('yields the text deltas in order', async () => {
        const { client } = clientFor({ stream: ['[{"q":"a",', '"a":"b",', '"type":"t"}]'] });

        expect(await collect(client.stream('FLASH_CARD', 'p'))).toEqual(['[{"q":"a",', '"a":"b",', '"type":"t"}]']);
    });

    it('does not ask the provider for a response format, so the wire text stays what the prompt describes', async () => {
        const { client, model } = clientFor({ stream: ['[]'] }, 'schema');

        await collect(client.stream('FLASH_CARD', 'p'));

        expect(model.doStreamCalls[0].responseFormat?.type ?? 'text').toBe('text');
    });

    it('fails after the last delta when the whole text does not match the schema', async () => {
        const { client } = clientFor({ stream: ['[{"q":"only a question"}]'] });

        await expect(collect(client.stream('FLASH_CARD', 'p'))).rejects.toBeInstanceOf(StructuredOutputError);
    });

    it('accepts any text for a summary', async () => {
        const { client } = clientFor({ stream: ['Just ', 'words'] });

        expect(await collect(client.stream('SHORT_SUMMARY', 'p'))).toEqual(['Just ', 'words']);
    });

    it('throws an error the provider reports in the middle of the stream, instead of ending quietly', async () => {
        const { client } = clientFor({ stream: ['[{"q"'], streamError: new Error('connection reset') });

        await expect(collect(client.stream('FLASH_CARD', 'p'))).rejects.toThrow('connection reset');
    });

    it('hands the abort signal to the provider so a client that left stops the work', async () => {
        const { client, model } = clientFor({ stream: ['[]'] });
        const controller = new AbortController();

        await collect(client.stream('FLASH_CARD', 'p', { abortSignal: controller.signal }));

        expect(model.doStreamCalls[0].abortSignal).toBe(controller.signal);
    });

    it('asks for a low reasoning effort only of a provider that takes the option', async () => {
        const takes = clientFor({ stream: ['[]'] }, 'prompt', undefined, true);
        const refuses = clientFor({ stream: ['[]'] }, 'prompt', undefined, false);

        await collect(takes.client.stream('FLASH_CARD', 'p', { reasoningEffort: 'low' }));
        await collect(takes.client.stream('FLASH_CARD', 'p'));
        await collect(refuses.client.stream('FLASH_CARD', 'p', { reasoningEffort: 'low' }));

        expect(takes.model.doStreamCalls[0].providerOptions).toEqual({ openai: { reasoningEffort: 'low' } });
        expect(takes.model.doStreamCalls[1].providerOptions).toBeUndefined();
        expect(refuses.model.doStreamCalls[0].providerOptions).toBeUndefined();
    });

    it('stops without an error when the signal is aborted', async () => {
        const { client } = clientFor({ stream: ['[{"q":"a","a":"b","type":"t"}]'] });
        const controller = new AbortController();
        controller.abort();

        await expect(
            collect(client.stream('FLASH_CARD', 'p', { abortSignal: controller.signal }))
        ).resolves.toBeDefined();
    });
});
