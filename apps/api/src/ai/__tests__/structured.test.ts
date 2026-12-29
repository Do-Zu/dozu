/* eslint-disable no-undef */
import { generateStructured } from '../structured';
import { structuredSpecFor } from '../schemas';
import { StructuredOutputError } from '../errors';
import { fakeModel } from '../testing/fakeProvider';
import type { StructuredStrategy } from '../types';

const cards = [{ q: 'What is X?', a: 'Y', type: 'term' }];
const spec = structuredSpecFor('FLASH_CARD')!;

const run = (strategy: StructuredStrategy, replies: string[], extra: Parameters<typeof fakeModel>[0] = {}) => {
    const model = fakeModel({ replies, ...extra });
    const result = generateStructured({
        model,
        capabilities: { structured: strategy, maxOutputTokens: 1000 },
        spec,
        prompt: 'Make flashcards',
        options: { system: 'You are a tutor', temperature: 0.3 },
    });
    return { model, result };
};

describe('generateStructured', () => {
    describe('prompt strategy (any local model)', () => {
        it('sends no response_format, puts the schema in the prompt, and reads a plain JSON array', async () => {
            const { model, result } = run('prompt', [JSON.stringify(cards)]);

            expect((await result).data).toEqual(cards);
            const call = model.doGenerateCalls[0];
            expect(call.responseFormat).toBeUndefined();
            expect(JSON.stringify(call.prompt)).toContain('JSON Schema');
            expect(JSON.stringify(call.prompt)).toContain('Make flashcards');
            expect(call.temperature).toBe(0.3);
            expect(call.maxOutputTokens).toBe(1000);
        });

        it('reads a reply wrapped in a code fence', async () => {
            const { result } = run('prompt', ['```json\n' + JSON.stringify(cards) + '\n```']);
            expect((await result).data).toEqual(cards);
        });

        it('reads a reply with chatter before and after the JSON', async () => {
            const { result } = run('prompt', [`Sure! Here you go: ${JSON.stringify(cards)} Hope that helps [1].`]);
            expect((await result).data).toEqual(cards);
        });

        it('works on a runner that answers 400 to response_format', async () => {
            const { result } = run('prompt', [JSON.stringify(cards)], { rejectResponseFormat: true });
            expect((await result).data).toEqual(cards);
        });
    });

    describe('json strategy', () => {
        it('asks for JSON mode and validates the reply itself', async () => {
            const { model, result } = run('json', [JSON.stringify(cards)]);

            expect((await result).data).toEqual(cards);
            expect(model.doGenerateCalls[0].responseFormat?.type).toBe('json');
        });
    });

    describe('schema strategy (hosted providers)', () => {
        it('hands the schema to the provider and returns the validated array', async () => {
            const { model, result } = run('schema', [JSON.stringify({ elements: cards })]);

            expect((await result).data).toEqual(cards);
            const format = model.doGenerateCalls[0].responseFormat as { type: string; schema?: unknown };
            expect(format.type).toBe('json');
            expect(format.schema).toBeDefined();
        });
    });

    describe.each(['prompt', 'json', 'schema'] as const)('repair (%s)', strategy => {
        const invalid =
            strategy === 'schema'
                ? JSON.stringify({ elements: [{ q: 'no answer' }] })
                : JSON.stringify([{ q: 'no answer' }]);
        const valid = strategy === 'schema' ? JSON.stringify({ elements: cards }) : JSON.stringify(cards);

        it('asks once more with what was wrong, and uses the corrected reply', async () => {
            const { model, result } = run(strategy, [invalid, valid]);

            expect((await result).data).toEqual(cards);
            expect(model.doGenerateCalls).toHaveLength(2);
            expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('no answer');
        });

        it('gives up after the repair with the raw reply and the issues', async () => {
            const { result } = run(strategy, [invalid]);

            await expect(result).rejects.toBeInstanceOf(StructuredOutputError);
            await expect(result).rejects.toMatchObject({ rawText: invalid });
            await expect(result).rejects.toHaveProperty('issues.length', expect.any(Number));
        });
    });

    it('does not retry when the provider itself fails', async () => {
        const { model, result } = run('prompt', [
            Object.assign(new Error('rate limited'), { statusCode: 429 }) as never,
        ]);

        await expect(result).rejects.toThrow('rate limited');
        expect(model.doGenerateCalls).toHaveLength(1);
    });
});

describe.each(['prompt', 'json', 'schema'] as const)('check of the caller (%s)', strategy => {
    const wrap = (value: unknown) => JSON.stringify(strategy === 'schema' ? { elements: value } : value);
    const bad = wrap([{ q: 'bad', a: 'Y', type: 'term' }]);
    const good = wrap(cards);
    const noBad = (data: unknown) =>
        (data as typeof cards).some(card => card.q === 'bad') ? ['The question must not be "bad".'] : [];

    const runChecked = (replies: string[], check: (data: unknown) => string[]) => {
        const model = fakeModel({ replies });
        const result = generateStructured({
            model,
            capabilities: { structured: strategy },
            spec,
            prompt: 'Make flashcards',
            check,
        });
        return { model, result };
    };

    it('costs no more requests when the reply passes the check', async () => {
        const { model, result } = runChecked([good], noBad);

        expect((await result).data).toEqual(cards);
        expect(model.doGenerateCalls).toHaveLength(1);
    });

    it('sends the problems back in the one repair attempt, and uses the corrected reply', async () => {
        const { model, result } = runChecked([bad, good], noBad);

        expect((await result).data).toEqual(cards);
        expect(model.doGenerateCalls).toHaveLength(2);
        expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('The question must not be');
    });

    it('never makes a third request: it gives up with the problems of the check', async () => {
        const { model, result } = runChecked([bad], noBad);

        await expect(result).rejects.toBeInstanceOf(StructuredOutputError);
        await expect(result).rejects.toMatchObject({ rawText: bad, issues: ['The question must not be "bad".'] });
        expect(model.doGenerateCalls).toHaveLength(2);
    });

    it('shares the one repair with the schema: a reply that fails the schema, then the check, costs 2 requests', async () => {
        const invalid = wrap([{ q: 'no answer' }]);
        const { model, result } = runChecked([invalid, bad], noBad);

        await expect(result).rejects.toBeInstanceOf(StructuredOutputError);
        expect(model.doGenerateCalls).toHaveLength(2);
    });

    it('hands the check the validated data, not the raw reply', async () => {
        const seen: unknown[] = [];
        const { result } = runChecked([good], data => (seen.push(data), []));

        await result;
        expect(seen).toEqual([cards]);
    });
});

describe.each(['prompt', 'json', 'schema'] as const)('a quiz answer outside its options (%s)', strategy => {
    const question = { q: 'Which?', o: ['w1', 'w2', 'w3', 'w4'], idx: 3, type: 'MULTIPLE CHOICE' };
    const reply = (patch: object) => {
        const questions = [{ ...question, ...patch }];
        return JSON.stringify(strategy === 'schema' ? { elements: questions } : questions);
    };

    it('is sent back to the model once, and the corrected reply is used', async () => {
        const model = fakeModel({ replies: [reply({ idx: 9 }), reply({})] });

        const result = await generateStructured({
            model,
            capabilities: { structured: strategy },
            spec: structuredSpecFor('QUIZ')!,
            prompt: 'Make a quiz',
        });

        expect(result.data).toMatchObject([{ o: question.o, idx: 3 }]);
        expect(model.doGenerateCalls).toHaveLength(2);
        expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('did not match');
        expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('position of the correct option');
    });
});
