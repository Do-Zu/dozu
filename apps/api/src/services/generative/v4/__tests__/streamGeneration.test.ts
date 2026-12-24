/* eslint-disable no-undef */
import { createStreamGenerationService } from '../streamGeneration.service';
import type { LlmClient } from '@/ai';

const collect = async (stream: AsyncIterable<string>) => {
    const parts: string[] = [];
    for await (const part of stream) parts.push(part);
    return parts;
};

const setup = () => {
    const stream = jest.fn().mockImplementation(async function* () {
        yield '[{"q":"a",';
        yield '"a":"b","type":"t"}]';
    });
    const service = createStreamGenerationService({ generate: jest.fn(), stream } as unknown as LlmClient);
    return { stream, service };
};

const commonOptions = (over: Record<string, unknown> = {}) => ({
    commonGenerateOptions: { numberOfItem: 7, difficulty: 'HARD', focus: 'definitions', listType: ['TERM'], ...over },
});

describe('stream generation (v4): the Learner’s Provider to the UI, nothing in between', () => {
    it('yields the text deltas of the Provider as they come', async () => {
        const { service } = setup();

        expect(await collect(service.start({ content: 'Plants make sugar', type: 'flashcard' }))).toEqual([
            '[{"q":"a",',
            '"a":"b","type":"t"}]',
        ]);
    });

    it('builds the prompt from the options of the request, which the v3 stream ignored', async () => {
        const { service, stream } = setup();

        await collect(service.start({ content: 'Plants make sugar', type: 'flashcard', options: commonOptions() }));

        const [type, prompt] = stream.mock.calls[0];
        expect(type).toBe('FLASH_CARD');
        expect(prompt).toContain('Plants make sugar');
        expect(prompt).toContain('exactly 7 flashcards');
    });

    it('takes the sampling settings from the difficulty, easy by default', async () => {
        const { service, stream } = setup();

        await collect(service.start({ content: 'c', type: 'quiz', options: commonOptions() }));
        await collect(service.start({ content: 'c', type: 'quiz' }));

        expect(stream.mock.calls[0][2]).toMatchObject({ temperature: 0.9, topP: 0.7 });
        expect(stream.mock.calls[1][2]).toMatchObject({ temperature: 0.3, topP: 0.5 });
    });

    it('never retries a failed Provider call by itself, as the Provider may bill each request', async () => {
        const { service, stream } = setup();

        await collect(service.start({ content: 'c', type: 'flashcard' }));

        expect(stream.mock.calls[0][2]).toMatchObject({ maxRetries: 0 });
    });

    it('hands the abort signal and the Learner’s chosen model to the Provider call', async () => {
        const { service, stream } = setup();
        const controller = new AbortController();
        const model = { connectionId: 'ollama', modelId: 'llama3' };

        await collect(service.start({ content: 'c', type: 'flashcard', options: { model } }, controller.signal));

        expect(stream.mock.calls[0][2]).toMatchObject({ abortSignal: controller.signal, selection: model });
    });

    it.each([
        ['flashcard', 'FLASH_CARD'],
        ['quiz', 'QUIZ'],
        ['mindmap', 'MIND_MAP'],
        ['feynman_review', 'FEYNMAN_REVIEW'],
        ['feynman_question', 'FEYNMAN_QUESTION'],
        ['short_summary', 'SHORT_SUMMARY'],
        ['multi_node_flashcard', 'MULTI_NODE_FLASHCARD'],
    ])('maps the request type %s to %s', async (requestType, promptType) => {
        const { service, stream } = setup();

        await collect(service.start({ content: 'c', type: requestType }));

        expect(stream.mock.calls[0][0]).toBe(promptType);
    });

    describe('refuses a bad request at once, before anything is streamed', () => {
        it.each([
            ['an unknown type', { content: 'c', type: 'poem' }],
            ['no content', { content: '', type: 'flashcard' }],
            ['too many items', { content: 'c', type: 'flashcard', options: commonOptions({ numberOfItem: 41 }) }],
            ['a malformed model', { content: 'c', type: 'flashcard', options: { model: { modelId: 'x' } } }],
        ])('%s', (_name, request) => {
            const { service, stream } = setup();

            expect(() => service.start(request as never)).toThrow(expect.objectContaining({ statusCode: 400 }));
            expect(stream).not.toHaveBeenCalled();
        });
    });

    it('lets a failure of the Provider reach the caller', async () => {
        const { service, stream } = setup();
        stream.mockImplementation(async function* () {
            yield 'x';
            throw new Error('connection reset');
        });

        await expect(collect(service.start({ content: 'c', type: 'flashcard' }))).rejects.toThrow('connection reset');
    });
});
