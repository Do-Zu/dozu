import assert from 'node:assert/strict';
import { ProviderError, type LlmClient } from '@/ai';
import { BadRequest } from '@/core/error';
import type { LessonSource } from '@/services/chat/lessonSource';
import { createExplainService, type ExplainStreamEvent } from '../explain.service';
import { caseEn, caseVi, fakeReply, PASSAGE_EN } from '../explain/__tests__/helpers';

/**
 * The explanation of a passage as the Local Service streams it: with a scripted provider, and no repository at all, because
 * nothing of an explanation is stored.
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

type StreamRequest = Parameters<LlmClient['stream']>[2];

function scriptedLlm(texts: string[], onCall?: (type: string, prompt: string, request: StreamRequest) => void) {
    const calls: Array<{ type: string; prompt: string; request: StreamRequest }> = [];
    const llm: Pick<LlmClient, 'stream'> = {
        stream: (type, prompt, request) => {
            calls.push({ type, prompt, request });
            onCall?.(type, prompt, request);
            const text = texts[calls.length - 1] ?? '';
            return (async function* () {
                for (let i = 0; i < text.length; i += 23) yield text.slice(i, i + 23);
            })();
        },
    };
    return { llm, calls };
}

const make = (llm: Pick<LlmClient, 'stream'>) => createExplainService({ llm, loadSource: async () => lesson });

async function collect(stream: AsyncGenerator<ExplainStreamEvent, void, unknown>) {
    const events: ExplainStreamEvent[] = [];
    for await (const event of stream) events.push(event);
    return events;
}

describe('explaining a passage', () => {
    const good = fakeReply(caseEn(), { plan: true, from: 0, breakStep2: false });

    it('streams the plan, each checked step once, and then that it is complete', async () => {
        const { llm } = scriptedLlm([good]);
        const events = await collect(await make(llm).explain({ ...key, passage, kind: 'why', language: 'en' }));
        assert.deepEqual(events.map(event => event.type), ['plan', 'step', 'step', 'step', 'completed']);
        const plan = events[0] as Extract<ExplainStreamEvent, { type: 'plan' }>;
        assert.equal(plan.title, 'The two ideas');
        assert.deepEqual(plan.steps, ['The first idea', 'How they work together', 'Seeing it in a real case']);
        const first = events[1] as Extract<ExplainStreamEvent, { type: 'step' }>;
        assert.equal(first.index, 0);
        assert.equal(first.step.name, 'The first idea');
        // what the player reads: a list of moves, and no quote or hidden text of the AI's format
        assert.deepEqual(Object.keys(first.step.sentences[0]).sort(), ['at', 'moves', 'say', 'source']);
        assert.equal(first.step.sentences[0].moves.length, 1);
        assert.deepEqual(events[4], { type: 'completed', outcome: 'complete', steps: 3 });
    });

    it('shows the two things of a comparison by their names, as the player does, not by the ids the writer used', async () => {
        const { llm } = scriptedLlm([good]);
        const events = await collect(await make(llm).explain({ ...key, passage, kind: 'why', language: 'en' }));
        const moves = events.flatMap(event => (event.type === 'step' ? event.step.sentences.flatMap(sentence => sentence.moves) : []));
        const compare = moves.find(move => move.type === 'compare');
        assert.ok(compare && compare.type === 'compare');
        assert.deepEqual([compare.a, compare.b], ['First idea', 'Second idea']);
        // everything else still names things by id, which the player resolves
        const send = moves.find(move => move.type === 'send');
        assert.deepEqual(send && send.type === 'send' && [send.from, send.to], ['a1', 'a2']);
    });

    const movesOf = (events: ExplainStreamEvent[]) => events.flatMap(event => (event.type === 'step' ? event.step.sentences.flatMap(sentence => sentence.moves) : []));

    it('names the things a search looks through, and the one it found, by what is on the board, not by ids', async () => {
        const { llm } = scriptedLlm([good]);
        const events = await collect(await make(llm).explain({ ...key, passage, kind: 'why', language: 'en' }));
        const search = movesOf(events).find(move => move.type === 'search');
        assert.ok(search && search.type === 'search');
        assert.deepEqual(search.through, ['First idea', 'Second idea']);
        assert.equal(search.found, 'Second idea');
    });

    describe('when two things have the same name', () => {
        // the second thing of the scripted reply is given the name of the first
        const twin = (reply: string) =>
            reply
                .split('\n')
                .filter(Boolean)
                .map(line => {
                    const object = JSON.parse(line);
                    for (const sentence of object.sentences ?? []) if (sentence.move?.id === 'a2') sentence.move.name = 'First idea';
                    return JSON.stringify(object);
                })
                .join('\n') + '\n';

        it('keeps the labels distinct, in the thing itself and in the search and the comparison that name it', async () => {
            const { llm } = scriptedLlm([twin(good)]);
            const events = await collect(await make(llm).explain({ ...key, passage, kind: 'why', language: 'en' }));
            const moves = movesOf(events);
            const placed = moves.filter(move => move.type === 'place').map(move => (move.type === 'place' ? [move.id, move.name] : []));
            assert.deepEqual(placed, [['a1', 'First idea'], ['a2', 'First idea (2)']]);
            const search = moves.find(move => move.type === 'search');
            assert.ok(search && search.type === 'search');
            assert.deepEqual(search.through, ['First idea', 'First idea (2)']);
            assert.equal(search.found, 'First idea (2)', 'the one that was found, not the first with that name');
            const compare = moves.find(move => move.type === 'compare');
            assert.ok(compare && compare.type === 'compare');
            assert.deepEqual([compare.a, compare.b], ['First idea', 'First idea (2)']);
        });

        it('still names a thing that is not renamed as it was', async () => {
            const { llm } = scriptedLlm([good]);
            const events = await collect(await make(llm).explain({ ...key, passage, kind: 'why', language: 'en' }));
            assert.deepEqual(movesOf(events).filter(move => move.type === 'place').map(move => (move.type === 'place' ? move.name : '')), ['First idea', 'Second idea']);
        });
    });

    it('hands a picture sentence over with no move: the trial looks up no pictures, so there is no frame to draw, and the words are still told', async () => {
        const { llm } = scriptedLlm([good]);
        const events = await collect(await make(llm).explain({ ...key, passage, kind: 'why', language: 'en' }));
        const sentences = events.flatMap(event => (event.type === 'step' ? event.step.sentences : []));
        // the third step of the scripted reply ends with a picture of "a1"
        const last = sentences.at(-1)!;
        assert.deepEqual(last.moves, []);
        assert.ok(last.say.length > 0);
        assert.ok(sentences.every(sentence => sentence.moves.every(move => move.type !== 'picture')));
        // the thing the picture belongs to is still on the board, and a later move may still name it by its id
        const placed = sentences.flatMap(sentence => sentence.moves).filter(move => move.type === 'place').map(move => (move.type === 'place' ? move.id : ''));
        assert.ok(placed.includes('a1'));
    });

    it('asks the provider as the test did: the system prompt of the language, no retry, a low effort, the learner\'s model', async () => {
        const { llm, calls } = scriptedLlm([good]);
        const selection = { connectionId: 'c1', modelId: 'm1' };
        // the questions have their own request (explain.questions.service.test.ts): here only the explanation is asked for
        await collect(await make(llm).explain({ ...key, passage, kind: 'why', language: 'en', confusion: 'I do not see why the height matters.', model: selection, questions: false }));
        assert.equal(calls.length, 1);
        assert.equal(calls[0].type, 'WHITEBOARD_EXPLAIN');
        assert.equal(calls[0].request?.maxRetries, 0);
        assert.equal(calls[0].request?.reasoningEffort, 'low');
        assert.deepEqual(calls[0].request?.selection, selection);
        assert.ok(calls[0].request?.system?.includes('JSON'));
        assert.ok(calls[0].prompt.includes('Kind of difficulty: Why it works'));
        assert.ok(calls[0].prompt.includes(PASSAGE_EN.split('\n')[0]));
        assert.ok(calls[0].prompt.includes('I do not see why the height matters.'));
    });

    it('is written in Vietnamese when asked', async () => {
        const vi = fakeReply(caseVi(), { plan: true, from: 0, breakStep2: false });
        const { llm, calls } = scriptedLlm([vi]);
        const events = await collect(await make(llm).explain({ ...key, passage, kind: 'why', language: 'vi' }));
        assert.equal(events.at(-1)?.type, 'completed');
        assert.ok(calls[0].prompt.includes('tiếng Việt'));
    });

    it('stops the request to the provider when every step is told', async () => {
        let signal: AbortSignal | undefined;
        const { llm } = scriptedLlm([good], (_type, _prompt, request) => (signal = request?.abortSignal));
        await collect(await make(llm).explain({ ...key, passage, kind: 'why', language: 'en' }));
        assert.equal(signal?.aborted, true);
    });

    it('stops the request to the provider and sends nothing more when the connection closes', async () => {
        const controller = new AbortController();
        let sent: AbortSignal | undefined;
        const { llm } = scriptedLlm([good], (_type, _prompt, request) => (sent = request?.abortSignal));
        const stream = await make(llm).explain({ ...key, passage, kind: 'why', language: 'en' }, controller.signal);
        assert.equal((await stream.next()).value?.type, 'plan');
        controller.abort();
        const rest: string[] = [];
        for await (const event of stream) rest.push(event.type);
        assert.deepEqual(rest, []);
        assert.equal(sent?.aborted, true);
    });

    it('says that words are better when the plan says so', async () => {
        const text = JSON.stringify({ type: 'plan', title: 'What the word means', steps: [], better: 'words' });
        const { llm } = scriptedLlm([text]);
        const events = await collect(await make(llm).explain({ ...key, passage, kind: 'why', language: 'en' }));
        assert.deepEqual(events, [{ type: 'plan', title: 'What the word means', steps: [] }, { type: 'completed', outcome: 'words', steps: 0 }]);
    });

    it('keeps the steps sent when the redo fails too, and says it could not be finished', async () => {
        const broken = fakeReply(caseEn(), { plan: true, from: 0, breakStep2: true });
        const restOfBroken = fakeReply(caseEn(), { plan: false, from: 1, breakStep2: true });
        const { llm } = scriptedLlm([broken, restOfBroken]);
        const stream = await make(llm).explain({ ...key, passage, kind: 'why', language: 'en' });
        const seen: string[] = [];
        let failure: unknown;
        try {
            for await (const event of stream) seen.push(event.type);
        } catch (error) {
            failure = error;
        }
        assert.deepEqual(seen, ['plan', 'step']);
        assert.equal((failure as Error).name, 'StructuredOutputError');
    });

    it('throws the error of the provider as it was, so that its code is kept', async () => {
        const failure = new ProviderError('rate limited', 429);
        const llm: Pick<LlmClient, 'stream'> = {
            stream: () =>
                (async function* () {
                    yield* [] as string[];
                    throw failure;
                })(),
        };
        const stream = await make(llm).explain({ ...key, passage, kind: 'why', language: 'en' });
        await assert.rejects(collect(stream), error => error === failure);
    });

    it('refuses what is not a passage of this lesson, a kind that has no board, and a language it does not write', async () => {
        const { llm, calls } = scriptedLlm([good]);
        const service = make(llm);
        await assert.rejects(service.explain({ ...key, passage: { kind: 'pdf', page: 1 }, kind: 'why', language: 'en' }), BadRequest);
        await assert.rejects(service.explain({ ...key, passage: { kind: 'video', start: 500, end: 600 }, kind: 'why', language: 'en' }), BadRequest);
        await assert.rejects(service.explain({ ...key, passage, kind: 'term', language: 'en' }), BadRequest);
        await assert.rejects(service.explain({ ...key, passage, kind: 'nonsense', language: 'en' }), BadRequest);
        await assert.rejects(service.explain({ ...key, passage, kind: 'why', language: 'fr' }), BadRequest);
        await assert.rejects(service.explain({ ...key, passage, kind: 'why', language: 'en', confusion: 5 }), BadRequest);
        await assert.rejects(createExplainService({ llm, loadSource: async () => null }).explain({ ...key, passage, kind: 'why', language: 'en' }), BadRequest);
        assert.equal(calls.length, 0, 'no request to the provider was made');
    });
});
