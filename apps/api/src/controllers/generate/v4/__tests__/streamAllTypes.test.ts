/* eslint-disable no-undef */
/**
 * Every request type through the v4 stream, end to end: Express route, controller, service, LlmClient and the fake
 * provider (`ai/testing/fakeProvider.ts`), with no network. Asserts what reaches the model (prompt, sampling, the
 * Learner's model choice) and the packets the web client reads, including the `code` of every kind of failure.
 */
import { APICallError } from 'ai';
import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
    setProviderResolver,
    StructuredOutputError,
    STREAM_ERROR_CODES,
    type ModelSelection,
    type ProviderResolver,
} from '@/ai';
import { fakeModel, type FakeModelScript } from '@/ai/testing/fakeProvider';
import { createEmptyProviderResolver } from '@/ai';
import { streamGeneration } from '../generate.controller';
import { errorHandler } from './errorHandler';

const card = { q: 'What is X?', a: 'Y', type: 'TERM' };
const question = { q: 'Which?', o: ['a', 'b'], idx: 0, type: 'MULTIPLE CHOICE', hint: '', explain: '' };
const mindmap = {
    nodes: [{ id: '1', position: { x: 0, y: 0 }, data: { label: 'Root', description: '', isRoot: true } }],
    edges: [],
};
const feynmanQuestion = { questions: [{ content: 'Explain X' }], hints: ['think'], detectedGaps: [] };
const feynmanReview = {
    scores: { overall: 1, clarity: 1, correctness: 1, simplicity: 1, structure: 1, analogyUse: 1 },
    feedback: { summary: 's', strengths: [], improvements: [] },
    improvedExplanation: 'e',
    stepByStep: [],
    hints: [],
    questions: [],
    detectedGaps: [],
    glossary: [],
    actionPlan: [],
};
const SUMMARY = '<p><strong>Photosynthesis</strong></p><ul class="list-disc ml-4"><li><p>Makes sugar</p></li></ul>';

/** The reply of each request type, valid for its schema, as the text the web client concatenates. */
const REPLY: Record<string, string> = {
    flashcard: JSON.stringify([card]),
    quiz: JSON.stringify([question]),
    mindmap: JSON.stringify(mindmap),
    multi_node_flashcard: JSON.stringify([{ nodeId: 'n1', flashcards: [card] }]),
    short_summary: SUMMARY,
    feynman_question: JSON.stringify(feynmanQuestion),
    feynman_review: JSON.stringify(feynmanReview),
};

const listen = (server: http.Server) =>
    new Promise<number>(resolve =>
        server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port))
    );

let app: http.Server;
let port: number;
let models: Array<{ selection?: ModelSelection; model: ReturnType<typeof fakeModel> }>;
let script: FakeModelScript;

beforeEach(async () => {
    models = [];
    const resolver: ProviderResolver = {
        listModels: async () => [],
        resolve: async selection => {
            const model = fakeModel(script);
            models.push({ selection, model });
            return {
                model,
                capabilities: { structured: 'prompt' },
                selection: selection ?? { connectionId: 'default', modelId: 'default-model' },
            };
        },
    };
    setProviderResolver(resolver);

    const api = express();
    api.use(express.json());
    api.post('/generate/v4/stream', (req, res, next) => streamGeneration(req, res).catch(next));
    api.use(errorHandler);
    app = http.createServer(api);
    port = await listen(app);
});

afterEach(async () => {
    setProviderResolver(createEmptyProviderResolver());
    app.closeAllConnections();
    await new Promise(resolve => app.close(resolve));
});

const post = (body: unknown) =>
    fetch(`http://127.0.0.1:${port}/generate/v4/stream`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    });

const packetsOf = (text: string) =>
    text
        .split('\n\n')
        .filter(Boolean)
        .map(line => JSON.parse(line.replace(/^data: /, '')));

const run = async (body: unknown) => packetsOf(await (await post(body)).text());

/** The prompt text that reached the model, and the settings it was called with. */
const sent = () => {
    const call = models[0].model.doStreamCalls[0];
    const user = call.prompt.find(message => message.role === 'user');
    const prompt = (user?.content as Array<{ type: string; text: string }>).map(part => part.text).join('');
    return { prompt, temperature: call.temperature, topP: call.topP };
};

const splitInTwo = (text: string) => [
    text.slice(0, Math.ceil(text.length / 2)),
    text.slice(Math.ceil(text.length / 2)),
];

describe('v4 stream: every request type, from request to the packets the web reads', () => {
    it.each(Object.keys(REPLY))('%s streams its reply in deltas, then completes', async type => {
        script = { stream: splitInTwo(REPLY[type]) };

        const packets = await run({ content: 'Plants make sugar from light', type });

        expect(packets[0]).toEqual({ status: 'connected' });
        expect(packets.at(-1)).toEqual({ status: 'completed' });
        const deltas = packets.slice(1, -1);
        expect(deltas.every(packet => packet.status === 'connected' && typeof packet.data === 'string')).toBe(true);
        expect(deltas.map(packet => packet.data).join('')).toBe(REPLY[type]);
        expect(sent().prompt).toContain('Plants make sugar from light');
    });

    it('the short summary arrives as the HTML text it is, not JSON', async () => {
        script = { stream: splitInTwo(SUMMARY) };

        const packets = await run({ content: 'c', type: 'short_summary' });

        expect(
            packets
                .slice(1, -1)
                .map(packet => packet.data)
                .join('')
        ).toBe(SUMMARY);
        expect(() => JSON.parse(SUMMARY)).toThrow();
    });

    it('takes the request type in any case', async () => {
        script = { stream: [REPLY.flashcard] };

        expect((await run({ content: 'c', type: 'FlashCard' })).at(-1)).toEqual({ status: 'completed' });
    });

    it('there is no long summary on the server: it is refused as a bad request, before the stream', async () => {
        const response = await post({ content: 'c', type: 'long_summary' });

        expect(response.status).toBe(400);
        expect(models).toHaveLength(0);
    });
});

describe('v4 stream: the options reach the model', () => {
    const common = { numberOfItem: 7, difficulty: 'HARD', focus: 'dates and names', listType: ['TERM', 'FILL BLANK'] };

    it('flashcard: count, difficulty, focus and card types are in the prompt; difficulty sets the sampling', async () => {
        script = { stream: [REPLY.flashcard] };

        await run({ content: 'c', type: 'flashcard', options: { commonGenerateOptions: common } });

        const { prompt, temperature, topP } = sent();
        expect(prompt).toContain('Generate exactly 7 flashcards');
        expect(prompt).toContain('**Difficulty:** HARD');
        expect(prompt).toContain('Focus strictly on dates and names');
        expect(prompt).toContain('TERM, FILL BLANK');
        expect({ temperature, topP }).toEqual({ temperature: 0.9, topP: 0.7 });
    });

    it('quiz: count, difficulty, focus and question types are in the prompt', async () => {
        script = { stream: [REPLY.quiz] };

        await run({
            content: 'c',
            type: 'quiz',
            options: { commonGenerateOptions: { ...common, difficulty: 'MEDIUM', listType: ['TRUE FALSE'] } },
        });

        const { prompt, temperature, topP } = sent();
        expect(prompt).toContain('Generate exactly 7 questions');
        expect(prompt).toContain('**Difficulty:** MEDIUM');
        expect(prompt).toContain('Focus strictly on dates and names');
        expect(prompt).toContain('TRUE FALSE');
        expect({ temperature, topP }).toEqual({ temperature: 0.6, topP: 0.6 });
    });

    it('without options the defaults apply and the sampling is the easy one', async () => {
        script = { stream: [REPLY.flashcard] };

        await run({ content: 'c', type: 'flashcard' });

        expect(sent().prompt).toContain('Generate exactly 20 flashcards');
        expect(sent()).toMatchObject({ temperature: 0.3, topP: 0.5 });
    });

    it('mind map: its type, instruction and colour theme are in the prompt', async () => {
        script = { stream: [REPLY.mindmap] };

        await run({
            content: 'c',
            type: 'mindmap',
            options: {
                mindmapGenerateOptions: {
                    type: 'detailed',
                    instruction: 'Group by century',
                    colorTheme: { name: 'Sea', colors: ['#001122', '#334455'] },
                },
            },
        });

        const { prompt } = sent();
        expect(prompt).toContain('create a detailed mindmap');
        expect(prompt).toContain('Additional Instructions: Group by century');
        expect(prompt).toContain('#001122,#334455');
    });

    it('mind map: without options it is abstract, with the default colours', async () => {
        script = { stream: [REPLY.mindmap] };

        await run({ content: 'c', type: 'mindmap' });

        expect(sent().prompt).toContain('create a abstract mindmap');
        expect(sent().prompt).not.toContain('Additional Instructions');
    });

    it('mind map: asks for each node with its parent, parents first, so the map can be drawn as it streams', async () => {
        script = { stream: [REPLY.mindmap] };

        await run({ content: 'c', type: 'mindmap' });

        const { prompt } = sent();
        expect(prompt).toContain('"parent": "id of the parent node, or null for the root node"');
        expect(prompt).toContain('never write a node before its parent');
    });

    it('mind map: a reply whose nodes name their parent is a valid mind map', async () => {
        const child = { id: '2', parent: '1', position: { x: 0, y: 0 }, data: { label: 'Child', description: '' } };
        const nodes = [{ ...mindmap.nodes[0], parent: null }, child];
        const edges = [{ id: 'e', source: '1', target: '2' }];
        script = { stream: [JSON.stringify({ nodes, edges })] };

        expect((await run({ content: 'c', type: 'mindmap' })).at(-1)).toEqual({ status: 'completed' });
    });

    it('multi-node flashcards: the node list, the options and the full content are in the prompt', async () => {
        script = { stream: [REPLY.multi_node_flashcard] };

        await run({
            content: 'FULL ORIGINAL CONTENT',
            type: 'multi_node_flashcard',
            options: {
                commonGenerateOptions: { ...common, numberOfItem: 12 },
                nodesData: [
                    {
                        nodeId: 'n1',
                        label: 'Roots',
                        description: 'About roots',
                        startSection: 'Roots are',
                        endSection: 'water.',
                    },
                    { nodeId: 'n2', label: 'Leaves', startSection: 'Leaves are', endSection: 'light.' },
                ],
            },
        });

        const { prompt } = sent();
        expect(prompt).toContain('NodeId: n1');
        expect(prompt).toContain('Label: Roots');
        expect(prompt).toContain('Description: About roots');
        expect(prompt).toContain('Start section: Roots are');
        expect(prompt).toContain('End section: ... light.');
        expect(prompt).toContain('NodeId: n2');
        expect(prompt).toContain('exactly **12**');
        expect(prompt).toContain('TERM, FILL BLANK');
        expect(prompt).toContain('FULL ORIGINAL CONTENT');
    });

    it('Feynman question and review: the content is the prompt, there are no options to pass', async () => {
        script = { stream: [REPLY.feynman_question] };
        await run({ content: 'MY EXPLANATION', type: 'feynman_question' });
        expect(sent().prompt).toContain('MY EXPLANATION');

        models = [];
        script = { stream: [REPLY.feynman_review] };
        await run({ content: 'MY EXPLANATION', type: 'feynman_review' });
        expect(sent().prompt).toContain('MY EXPLANATION');
    });
});

describe('v4 stream: model selection', () => {
    it('hands the Learner’s chosen connection and model to the resolver', async () => {
        script = { stream: [REPLY.flashcard] };

        await run({
            content: 'c',
            type: 'flashcard',
            options: { model: { connectionId: 'ollama', modelId: 'llama3' } },
        });

        expect(models[0].selection).toEqual({ connectionId: 'ollama', modelId: 'llama3' });
    });

    it('leaves the choice to the resolver’s default when the request has none', async () => {
        script = { stream: [REPLY.flashcard] };

        await run({ content: 'c', type: 'flashcard' });

        expect(models[0].selection).toBeUndefined();
    });

    it('refuses a malformed model before the stream starts, and never resolves a model', async () => {
        const response = await post({ content: 'c', type: 'flashcard', options: { model: { modelId: 'x' } } });

        expect(response.status).toBe(400);
        expect(models).toHaveLength(0);
    });
});

describe('v4 stream: every failure is an error packet with a stable code', () => {
    const apiError = (statusCode: number, message: string) =>
        new APICallError({ message, url: 'http://provider.test', requestBodyValues: {}, statusCode });

    it.each([
        ['the Provider rate-limits (429)', apiError(429, 'Rate limit reached'), 'usage_limit'],
        ['the Provider has no credit (402)', apiError(402, 'Insufficient credits'), 'usage_limit'],
        ['the Provider rejects the key (401)', apiError(401, 'Invalid API key'), 'signin_required'],
        ['the content does not fit (413)', apiError(413, 'Request entity too large'), 'context_too_long'],
        [
            'the content does not fit (400, OpenAI wording)',
            apiError(400, "This model's maximum context length is 8192 tokens"),
            'context_too_long',
        ],
        ['the Provider breaks (500)', apiError(500, 'Internal error'), 'provider_error'],
        ['something unknown fails', new Error('socket hang up'), 'provider_error'],
    ])('%s', async (_name, error, code) => {
        script = { stream: ['[{"q":'], streamError: error };

        const packets = await run({ content: 'c', type: 'flashcard' });

        expect(packets.slice(0, 2)).toEqual([{ status: 'connected' }, { status: 'connected', data: '[{"q":' }]);
        expect(packets.at(-1)).toEqual({ status: 'error', message: expect.stringContaining(error.message), code });
    });

    it('a reply in the wrong format is invalid_output, with the model’s reply already streamed', async () => {
        script = { stream: ['[{"q":"only a question"}]'] };

        const packets = await run({ content: 'c', type: 'flashcard' });

        expect(packets.at(-1)).toMatchObject({ status: 'error', code: 'invalid_output' });
        expect(packets.at(-2)).toEqual({ status: 'connected', data: '[{"q":"only a question"}]' });
    });

    it('a reply that is not JSON at all is invalid_output', async () => {
        script = { stream: ['Sure! Here are your cards'] };

        expect((await run({ content: 'c', type: 'mindmap' })).at(-1)).toMatchObject({ code: 'invalid_output' });
    });

    it('no connection set up is no_provider, as the first thing after connected', async () => {
        setProviderResolver(createEmptyProviderResolver());

        const packets = await run({ content: 'c', type: 'flashcard' });

        expect(packets).toEqual([
            { status: 'connected' },
            { status: 'error', message: 'No AI provider is set up yet', code: 'no_provider' },
        ]);
    });

    it('every error packet carries one of the documented codes', async () => {
        script = { stream: [], streamError: new StructuredOutputError('x', '', []) };

        const packets = await run({ content: 'c', type: 'quiz' });

        expect(STREAM_ERROR_CODES).toContain(packets.at(-1).code);
    });
});
