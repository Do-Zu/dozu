/* eslint-disable no-undef */
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';

const sse = { isClientConnected: jest.fn(), sendEvent: jest.fn() };
const local = { generateContentLocally: jest.fn() };
const provider = {
    canLLMProcess: jest.fn().mockResolvedValue(true),
    handleRateLimitResponse: jest.fn().mockResolvedValue(true),
    getModel: jest.fn().mockReturnValue('m'),
    getApiKey: jest.fn().mockReturnValue('k'),
    getProviderBaseUrl: jest.fn().mockReturnValue('http://x'),
};

jest.mock('@/services/sse/sse.service', () => ({ sseManager: sse }));
jest.mock('../../local/localGeneration.service', () => ({ generateContentLocally: local.generateContentLocally }));
jest.mock('../../llm/strategies/providers/openai/openai.service', () => ({ OpenAIService: jest.fn(() => provider) }));
jest.mock('@/libs/queue', () => ({ jobQueue: new (jest.requireActual('@/libs/queue/inMemoryJobQueue').InMemoryJobQueue)() }));

import { GenerativeService } from '../generative.service';

async function waitFor(check: () => boolean | Promise<boolean>) {
    for (let i = 0; i < 200; i++) {
        if (await check()) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error('condition not met in time');
}

describe('GenerativeService without Redis', () => {
    let queue: InMemoryJobQueue;
    let service: GenerativeService;

    beforeEach(() => {
        queue = new InMemoryJobQueue();
        service = new GenerativeService(queue);
        sse.isClientConnected.mockReturnValue(false);
    });

    afterEach(async () => {
        await queue.stop();
    });

    const request = { content: 'text', type: 'flashcard' } as any;

    it('generates through the local queue and keeps the result for polling', async () => {
        local.generateContentLocally.mockImplementation(async (payload: any) => ({
            jobId: payload.jobId,
            data: [{ q: 'a' }],
        }));

        const registered = await service.registerGenerateContentByLLM(request);

        expect(registered.status).toBe('register');

        await waitFor(async () => (await service.getJobStatus(registered.jobId, 'FLASH_CARD')).status === 'completed');
        const status = await service.getJobStatus(registered.jobId, 'FLASH_CARD');
        expect(status).toMatchObject({ jobId: registered.jobId, status: 'completed', data: [{ q: 'a' }] });
    });

    it('pushes the result to the SSE client when it is connected', async () => {
        sse.isClientConnected.mockReturnValue(true);
        local.generateContentLocally.mockImplementation(async (payload: any) => ({
            jobId: payload.jobId,
            data: { cards: [{ q: 'b' }] },
        }));

        const registered = await service.registerGenerateContentByLLM(request);

        await waitFor(() => sse.sendEvent.mock.calls.length > 0);
        expect(sse.sendEvent).toHaveBeenCalledWith(
            registered.jobId,
            expect.objectContaining({ cards: [{ q: 'b' }], type: 'FLASH_CARD' }),
            false
        );
    });

    it('reports a job it has never seen as not found', async () => {
        await expect(service.getJobStatus('unknown', 'FLASH_CARD')).rejects.toThrow(/not found/i);
    });

    it('rejects registration when local generation fails', async () => {
        sse.isClientConnected.mockReturnValue(true);
        local.generateContentLocally.mockImplementation(async () => {
            throw new Error('generation down');
        });

        await expect(service.registerGenerateContentByLLM(request)).rejects.toBeDefined();
    });
});
