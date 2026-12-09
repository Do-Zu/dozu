/* eslint-disable no-undef */
/** The stream the web client reads from POST /generate/v3/llm/stream, as GenerativeService produces it. */
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';
import type { LlmClient } from '@/ai';

jest.mock('@/services/sse/sse.service', () => ({ sseManager: { isClientConnected: jest.fn(), sendEvent: jest.fn() } }));
jest.mock('@/libs/queue', () => ({
    jobQueue: new (jest.requireActual('@/libs/queue/inMemoryJobQueue').InMemoryJobQueue)(),
}));

import { GenerativeService } from '../generative.service';

const collect = async (stream: AsyncIterable<unknown>) => {
    const packets: unknown[] = [];
    for await (const packet of stream) packets.push(packet);
    return packets;
};

describe('GenerativeService.streamGenerateContent', () => {
    let queue: InMemoryJobQueue;
    let stream: jest.Mock;
    let service: GenerativeService;

    beforeEach(() => {
        queue = new InMemoryJobQueue();
        stream = jest.fn().mockImplementation(async function* () {
            yield '[{"q":"a",';
            yield '"a":"b","type":"t"}]';
        });
        service = new GenerativeService(queue, { llmClient: { generate: jest.fn(), stream } as unknown as LlmClient });
    });

    afterEach(async () => {
        await queue.stop();
    });

    it('yields { status: "connected", data: <text delta> } for every delta, as before', async () => {
        const packets = await collect(
            service.streamGenerateContent({ content: 'Plants make sugar', type: 'flashcard' })
        );

        expect(packets).toEqual([
            { status: 'connected', data: '[{"q":"a",' },
            { status: 'connected', data: '"a":"b","type":"t"}]' },
        ]);
    });

    it('asks for the schema of the requested type and gives the client abort signal to the model', async () => {
        const controller = new AbortController();

        await collect(service.streamGenerateContent({ content: 'Plants make sugar', type: 'quiz' }, controller.signal));

        expect(stream).toHaveBeenCalledWith('QUIZ', expect.stringContaining('Plants make sugar'), {
            abortSignal: controller.signal,
        });
    });

    it('uses the model the Learner chose for this request', async () => {
        const model = { connectionId: 'ollama', modelId: 'llama3' };

        await collect(service.streamGenerateContent({ content: 'c', type: 'flashcard', options: { model } }));

        expect(stream.mock.calls[0][2]).toMatchObject({ selection: model });
    });

    it('streams the summary as plain text', async () => {
        await collect(service.streamGenerateContent({ content: 'Plants make sugar', type: 'short_summary' }));

        expect(stream.mock.calls[0][0]).toBe('SHORT_SUMMARY');
    });

    it('lets a failure of the stream reach the caller', async () => {
        stream.mockImplementation(async function* () {
            yield 'x';
            throw new Error('connection reset');
        });

        await expect(collect(service.streamGenerateContent({ content: 'c', type: 'flashcard' }))).rejects.toThrow(
            'connection reset'
        );
    });
});
