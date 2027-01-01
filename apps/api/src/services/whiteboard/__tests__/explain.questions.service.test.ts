import assert from 'node:assert/strict';
import { ProviderError, StructuredOutputError, type LlmClient } from '@/ai';
import { BadRequest } from '@/core/error';
import type { LessonSource } from '@/services/chat/lessonSource';
import { createExplainService, type ExplainStreamEvent } from '../explain.service';
import { caseEn, caseVi, fakeReply } from '../explain/__tests__/helpers';
import type { QuestionSummary } from '../explain/questionSession';

/**
 * The questions after the steps, as the Local Service streams them: with a scripted provider, and no repository. The first
 * request is the explanation; the second, only when the whole explanation was told, asks for the questions.
 */
const lesson: LessonSource = {
    kind: 'video',
    units: [
        { start: 65, text: 'a tank holds water and a pipe leads from the tank to a tap' },
        { start: 80, text: 'when you open the tap the water runs down the pipe because the tank is higher than the tap' },
        { start: 98, text: 'if the tank is lower than the tap the water cannot run out by itself' },
    ],
};
const passage = { kind: 'video', start: 60, end: 100 };
const key = { userId: 1, topicId: 7, title: 'Why water runs from a tank' };
const request = { ...key, passage, kind: 'why', language: 'en' };

type StreamRequest = Parameters<LlmClient['stream']>[2];
type Script = string | Error | ((prompt: string, request: StreamRequest) => AsyncIterable<string>);

/** The explanation of the helpers ends step 2 with the three parts a1, a2 and w1 on the board. */
const good = fakeReply(caseEn(), { plan: true, from: 0, breakStep2: false });
const goodVi = fakeReply(caseVi(), { plan: true, from: 0, breakStep2: false });
const question = {
    ask: 'The tank is moved below the tap. Which idea would the water have to follow to run out?',
    answer: 'a2',
    why: 'Water runs out only when the tank is higher than the tap, so the second idea matters most.',
    help: { step: 2, sentence: 3 },
};
const line = (step: number, extra: object = {}) => JSON.stringify({ type: 'question', step, ...question, ...extra });
const questions = `${line(2)}\n`;

function scriptedLlm(scripts: Script[], onCall?: (count: number, type: string) => void) {
    const calls: Array<{ type: string; prompt: string; request: StreamRequest }> = [];
    const llm: Pick<LlmClient, 'stream'> = {
        stream: (type, prompt, options) => {
            calls.push({ type, prompt, request: options });
            onCall?.(calls.length, type);
            const script = scripts[calls.length - 1] ?? '';
            if (typeof script === 'function') return script(prompt, options) as AsyncGenerator<string, void, unknown>;
            return (async function* () {
                if (script instanceof Error) throw script;
                for (let i = 0; i < script.length; i += 23) yield script.slice(i, i + 23);
            })();
        },
    };
    return { llm, calls };
}

const make = (llm: Pick<LlmClient, 'stream'>, extra: Partial<Parameters<typeof createExplainService>[0]> = {}) => createExplainService({ llm, loadSource: async () => lesson, ...extra });

async function collect(stream: AsyncGenerator<ExplainStreamEvent, void, unknown>) {
    const events: ExplainStreamEvent[] = [];
    for await (const event of stream) events.push(event);
    return events;
}

const types = (events: ExplainStreamEvent[]) => events.map(event => event.type);

describe('the questions after an explanation', () => {
    it('asks for them in one more request once every step is told, and hands the question over after "completed"', async () => {
        const { llm, calls } = scriptedLlm([good, questions]);
        const events = await collect(await make(llm).explain(request));
        assert.deepEqual(types(events), ['plan', 'step', 'step', 'step', 'completed', 'question']);
        assert.equal(calls.length, 2);
        const asked = events.at(-1) as Extract<ExplainStreamEvent, { type: 'question' }>;
        assert.equal(asked.index, 1);
        assert.deepEqual(asked.question, { ask: question.ask, answer: 'a2', why: question.why, help: question.help });
    });

    it('counts the explanation as finished BEFORE the request for questions begins', async () => {
        const seen: string[] = [];
        const { llm } = scriptedLlm([good, questions], (count, type) => seen.push(`request ${count} ${type}`));
        const stream = await make(llm).explain(request);
        for await (const event of stream) seen.push(event.type);
        assert.ok(seen.indexOf('completed') < seen.indexOf('request 2 WHITEBOARD_EXPLAIN_QUESTIONS'), seen.join(' | '));
        assert.ok(seen.indexOf('request 2 WHITEBOARD_EXPLAIN_QUESTIONS') < seen.indexOf('question'));
    });

    it('does not begin the request until the page has taken "completed"', async () => {
        const { llm, calls } = scriptedLlm([good, questions]);
        const stream = await make(llm).explain(request);
        let event = await stream.next();
        while (event.value?.type !== 'completed') event = await stream.next();
        assert.equal(calls.length, 1, 'still only the explanation');
        await stream.next();
        assert.equal(calls.length, 2);
    });

    it('asks as the explanation does: no retry, a low effort, the learner\'s model, its own type, the system prompt of the language', async () => {
        const { llm, calls } = scriptedLlm([good, questions]);
        const selection = { connectionId: 'c1', modelId: 'm1' };
        await collect(await make(llm).explain({ ...request, model: selection, confusion: 'I do not see why the height matters.' }));
        const second = calls[1];
        assert.equal(second.type, 'WHITEBOARD_EXPLAIN_QUESTIONS');
        assert.equal(second.request?.maxRetries, 0);
        assert.equal(second.request?.reasoningEffort, 'low');
        assert.deepEqual(second.request?.selection, selection);
        assert.ok(second.request?.system?.includes('{"type":"question","step":1'));
        assert.ok(second.request?.abortSignal);
        assert.notEqual(second.request?.system, calls[0].request?.system);
    });

    it('puts into the request the passage, the confusion, the told steps, and the parts of each step by the names the player shows', async () => {
        const twin = good
            .split('\n')
            .filter(Boolean)
            .map(text => {
                const object = JSON.parse(text);
                for (const sentence of object.sentences ?? []) if (sentence.move?.id === 'a2') sentence.move.name = 'First idea';
                return JSON.stringify(object);
            })
            .join('\n');
        const { llm, calls } = scriptedLlm([twin, questions]);
        await collect(await make(llm).explain({ ...request, confusion: 'I do not see why the height matters.' }));
        const prompt = calls[1].prompt;
        assert.ok(prompt.includes('<lesson>') && prompt.includes('a tank holds water'));
        assert.ok(prompt.includes('<confusion>\nI do not see why the height matters.\n</confusion>'));
        assert.ok(prompt.includes('Step 2: How they work together'));
        assert.ok(prompt.includes('1. The lesson gives three small words to remember.'));
        assert.ok(prompt.includes('- a1: First idea'));
        assert.ok(prompt.includes('- a2: First idea (2)'), 'the label the player shows, which keeps the two apart');
        assert.ok(prompt.includes('- w1: one two three'));
        // step 1 has two parts, and step 3 two as well: no question for them
        assert.ok(prompt.split('No question for this step').length - 1 >= 2);
    });

    it('is in Vietnamese when asked', async () => {
        const { llm, calls } = scriptedLlm([goodVi, '']);
        await collect(await make(llm).explain({ ...request, language: 'vi' }));
        assert.ok(calls[1].prompt.includes('tiếng Việt'));
        assert.equal(calls[1].request?.system?.includes('Bạn là một gia sư'), true);
    });

    describe('is never asked', () => {
        it('when the learner turned questions off: the page says so in the request', async () => {
            const { llm, calls } = scriptedLlm([good, questions]);
            const events = await collect(await make(llm).explain({ ...request, questions: false }));
            assert.equal(calls.length, 1);
            assert.deepEqual(types(events), ['plan', 'step', 'step', 'step', 'completed']);
        });

        it('when words would help more than a board', async () => {
            const { llm, calls } = scriptedLlm([JSON.stringify({ type: 'plan', title: 'What the word means', steps: [], better: 'words' }), questions]);
            const events = await collect(await make(llm).explain(request));
            assert.equal(calls.length, 1);
            assert.equal(events.at(-1)?.type, 'completed');
        });

        it('when the explanation stopped: the redo failed', async () => {
            const broken = fakeReply(caseEn(), { plan: true, from: 0, breakStep2: true });
            const restOfBroken = fakeReply(caseEn(), { plan: false, from: 1, breakStep2: true });
            const { llm, calls } = scriptedLlm([broken, restOfBroken, questions]);
            await assert.rejects(collect(await make(llm).explain(request)), (error: Error) => error.name === 'StructuredOutputError');
            assert.equal(calls.length, 2, 'the explanation and its redo, and no request for questions');
        });

        it('when the provider failed while explaining', async () => {
            const { llm, calls } = scriptedLlm([new ProviderError('rate limited', 429), questions]);
            await assert.rejects(collect(await make(llm).explain(request)));
            assert.equal(calls.length, 1);
        });

        it('when the learner left before the explanation was told', async () => {
            const controller = new AbortController();
            const { llm, calls } = scriptedLlm([good, questions]);
            const stream = await make(llm).explain(request, controller.signal);
            await stream.next();
            controller.abort();
            await collect(stream);
            assert.equal(calls.length, 1);
        });

        it('when the learner left at the end of the explanation: the connection closes after "completed"', async () => {
            const controller = new AbortController();
            const { llm, calls } = scriptedLlm([good, questions]);
            const stream = await make(llm).explain(request, controller.signal);
            let event = await stream.next();
            while (event.value?.type !== 'completed') event = await stream.next();
            controller.abort();
            assert.deepEqual(await collect(stream), []);
            assert.equal(calls.length, 1);
        });
    });

    it('asks for the question only the once: a redo of the explanation does not ask twice', async () => {
        const broken = fakeReply(caseEn(), { plan: true, from: 0, breakStep2: true });
        const rest = fakeReply(caseEn(), { plan: false, from: 1, breakStep2: false });
        const { llm, calls } = scriptedLlm([broken, rest, questions]);
        const events = await collect(await make(llm).explain(request));
        assert.deepEqual(calls.map(call => call.type), ['WHITEBOARD_EXPLAIN', 'WHITEBOARD_EXPLAIN', 'WHITEBOARD_EXPLAIN_QUESTIONS']);
        assert.equal(events.filter(event => event.type === 'question').length, 1);
    });

    it('validates what the page says about questions, before any request to the provider', async () => {
        const { llm, calls } = scriptedLlm([good]);
        const service = make(llm);
        for (const bad of ['no', 0, null, {}, 'false']) await assert.rejects(service.explain({ ...request, questions: bad }), BadRequest, String(bad));
        await service.explain({ ...request, questions: true });
        await service.explain({ ...request, questions: undefined });
        assert.equal(calls.length, 0);
    });

    describe('when anything goes wrong with the questions, the explanation stays as it was told', () => {
        const told = (events: ExplainStreamEvent[]) => types(events.filter(event => event.type !== 'question'));
        const untouched = ['plan', 'step', 'step', 'step', 'completed'];

        const failures: Array<[string, Script]> = [
            ['the provider fails at once', new ProviderError('no provider', 400)],
            ['the provider is over its quota', new ProviderError('over quota', 429)],
            ['the reply is not in the format', new StructuredOutputError('bad', 'text', ['x'])],
            ['the provider fails in the middle of a line', (() => (async function* () { yield questions.slice(0, 30); await Promise.resolve(); throw new Error('cut'); })()) as Script],
            ['the reply is nonsense', 'I am sorry, I cannot write questions. {"type": "question" oops'],
            ['the reply is empty', ''],
            ['every question fails a check', line(2, { answer: 'nowhere' })],
        ];
        for (const [name, script] of failures) {
            it(`${name}: no error, no question, every step as told`, async () => {
                const { llm } = scriptedLlm([good, script]);
                const events = await collect(await make(llm).explain(request));
                assert.deepEqual(told(events), untouched);
                assert.equal(events.filter(event => event.type === 'question').length, 0);
            });
        }

        it('the provider is too slow: it is stopped, with no error', async () => {
            let signal: AbortSignal | undefined;
            const slow: Script = (_prompt, options) => {
                signal = options?.abortSignal;
                return (async function* () {
                    yield '';
                    await new Promise(resolve => options?.abortSignal?.addEventListener('abort', resolve, { once: true }));
                })();
            };
            const { llm } = scriptedLlm([good, slow]);
            const events = await collect(await make(llm, { questionsTimeoutMs: 30 }).explain(request));
            assert.deepEqual(told(events), untouched);
            assert.equal(signal?.aborted, true);
        });

        it('keeps the steps exactly as they are with or without questions', async () => {
            const withQuestions = await collect(await make(scriptedLlm([good, questions]).llm).explain(request));
            const without = await collect(await make(scriptedLlm([good]).llm).explain({ ...request, questions: false }));
            assert.deepEqual(withQuestions.filter(event => event.type !== 'question'), without);
        });
    });

    it('hands over the questions of several steps in step order, and only the ones that pass', async () => {
        const two = `${line(2)}\n${line(3, { answer: 'nowhere' })}\n`;
        const { llm } = scriptedLlm([good, two]);
        const events = await collect(await make(llm).explain(request));
        assert.deepEqual(events.filter(event => event.type === 'question').map(event => (event as Extract<ExplainStreamEvent, { type: 'question' }>).index), [1]);
    });

    it('logs counts and reason codes only, never the text of the lesson or of a question', async () => {
        const logged: QuestionSummary[] = [];
        const { llm } = scriptedLlm([good, `${line(2, { answer: 'nowhere' })}\n`]);
        await collect(await make(llm, { onQuestionSummary: summary => logged.push(summary) }).explain(request));
        assert.equal(logged.length, 1);
        assert.deepEqual(logged[0].leftOut, { 'answer-not-on-board': 1 });
        const text = JSON.stringify(logged);
        assert.ok(!text.includes('tank') && !text.includes('water') && !text.includes('idea'));
    });
});
