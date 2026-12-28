/* eslint-disable no-undef */
import { createLlmClient } from '@/ai/llmClient';
import { StructuredOutputError } from '@/ai/errors';
import { fakeModel } from '@/ai/testing/fakeProvider';
import type { StructuredStrategy } from '@/ai/types';
import { answerCheckSchema, type WhiteboardBoard } from '@/ai/schemas';
import { boardCheck } from '../boardChecks';
import { checkAnswerCheck } from '../replyChecks';
import { ANSWER_CHECK_SYSTEM_PROMPT, BOARD_SYSTEM_PROMPT, answerCheckPrompt, boardPrompt } from '../whiteboard.prompt';

/**
 * The board is made with whatever Provider the Learner connected, through the one AI client: nothing here knows
 * Claude. A model that only follows the prompt (`prompt`), one with a JSON mode (`json`) and one with an enforced
 * schema (`schema`) must all cost two requests at most.
 */
const units = [
    { start: 744, text: 'The driver talks to the cluster manager and asks for resources.' },
    { start: 758, text: 'The cluster manager launches executors on the worker nodes.' },
];
const good: WhiteboardBoard = {
    shape: 'map',
    question: 'The Driver asks for resources. What does the Cluster Manager do next?',
    parts: [
        { id: 'driver', title: 'Driver', note: 'asks', source: 'lesson', at: '12:24', quote: 'talks to the cluster manager and asks for resources' },
        { id: 'slot', title: '?', note: '', source: 'lesson', at: '12:38', quote: 'launches executors on the worker nodes' },
        { id: 'exec', title: 'Executors', note: 'run tasks', source: 'added', at: '', quote: '' },
    ],
    links: [
        { from: 'driver', to: 'slot', label: 'then it' },
        { from: 'slot', to: 'exec', label: 'so these run' },
    ],
    slotPartId: 'slot',
    answerIdea: ['The cluster manager starts executors on the worker nodes'],
    answerTitle: 'Launches executors',
    explain: { question: 'q', keyPoints: ['a', 'b'], modelAnswer: 'm' },
    card: { front: 'f', back: 'b' },
    better: 'board',
    needsScreen: false,
};
const leaking: WhiteboardBoard = { ...good, question: `${good.question} It launches executors on the worker nodes.` };

function clientFor(structured: StructuredStrategy, replies: unknown[]) {
    const model = fakeModel({ replies: replies.map(reply => JSON.stringify(reply)) });
    const client = createLlmClient({
        maxRetries: 0,
        resolver: {
            listModels: async () => [],
            resolve: async selection => ({ model, capabilities: { structured }, selection: selection ?? { connectionId: 'any', modelId: 'any' } }),
        },
    });
    return { model, client };
}

const request = { system: BOARD_SYSTEM_PROMPT, maxRetries: 0, check: (data: unknown) => boardCheck({ units, language: 'en' })(data as WhiteboardBoard) };
const prompt = boardPrompt({ title: 'Spark', kind: 'How it fits together', language: 'en', excerpts: '[12:24] the driver talks to the cluster manager' });

describe.each(['prompt', 'json', 'schema'] as const)('a board from a Provider with the %s strategy', strategy => {
    it('costs one request when the board passes the checks', async () => {
        const { client, model } = clientFor(strategy, [good]);

        expect((await client.generate('WHITEBOARD_BOARD', prompt, request)).data).toMatchObject({ slotPartId: 'slot' });
        expect(model.doGenerateCalls).toHaveLength(1);
    });

    it('sends the problems of the checks back once, and costs two requests', async () => {
        const { client, model } = clientFor(strategy, [leaking, good]);

        await client.generate('WHITEBOARD_BOARD', prompt, request);

        expect(model.doGenerateCalls).toHaveLength(2);
        expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('gives the answer away');
    });

    it('never costs a third request: a second failed board is left to the chat fallback', async () => {
        const { client, model } = clientFor(strategy, [leaking]);

        await expect(client.generate('WHITEBOARD_BOARD', prompt, request)).rejects.toBeInstanceOf(StructuredOutputError);
        expect(model.doGenerateCalls).toHaveLength(2);
    });
});

describe.each(['prompt', 'json', 'schema'] as const)('an answer check from a Provider with the %s strategy', strategy => {
    const learnerText = 'it splits the code';
    const answerTitle = 'Launches executors';
    const asked = answerCheckPrompt({ title: 'Spark', language: 'en', excerpts: '[12:24] x', board: { ...good, answerIdea: good.answerIdea }, previous: [], answer: learnerText });
    const options = {
        system: ANSWER_CHECK_SYSTEM_PROMPT,
        maxRetries: 0,
        check: (data: unknown) => checkAnswerCheck(answerCheckSchema.parse(data), { answerTitle, learnerText }),
    };
    const fine = { verdict: 'not_yet', reply: 'The Driver does that itself [12:49]. Who starts the Executors?' };
    const leaks = { verdict: 'not_yet', reply: 'No: the manager launches executors.' };

    it('costs one request when the reply passes', async () => {
        const { client, model } = clientFor(strategy, [fine]);

        expect((await client.generate('WHITEBOARD_ANSWER_CHECK', asked, options)).data).toMatchObject({ verdict: 'not_yet' });
        expect(model.doGenerateCalls).toHaveLength(1);
    });

    it('sends a reply that states the answer back once, and never a third time', async () => {
        const repaired = clientFor(strategy, [leaks, fine]);
        await repaired.client.generate('WHITEBOARD_ANSWER_CHECK', asked, options);
        expect(repaired.model.doGenerateCalls).toHaveLength(2);
        expect(JSON.stringify(repaired.model.doGenerateCalls[1].prompt)).toContain('states the answer');

        const failing = clientFor(strategy, [leaks]);
        await expect(failing.client.generate('WHITEBOARD_ANSWER_CHECK', asked, options)).rejects.toBeInstanceOf(StructuredOutputError);
        expect(failing.model.doGenerateCalls).toHaveLength(2);
    });
});

it("uses the Learner's choice of model", async () => {
    const seen: unknown[] = [];
    const client = createLlmClient({
        maxRetries: 0,
        resolver: {
            listModels: async () => [],
            resolve: async selection => {
                seen.push(selection);
                return { model: fakeModel({ replies: [JSON.stringify(good)] }), capabilities: { structured: 'prompt' }, selection: selection! };
            },
        },
    });

    await client.generate('WHITEBOARD_BOARD', prompt, { ...request, selection: { connectionId: 'ollama', modelId: 'llama3' } });

    expect(seen).toEqual([{ connectionId: 'ollama', modelId: 'llama3' }]);
});
