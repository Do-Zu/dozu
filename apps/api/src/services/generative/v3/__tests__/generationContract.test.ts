/* eslint-disable no-undef */
/**
 * The contract the web client relies on while a generation runs: the 202 body of POST /generate, the poll body of
 * the status route, and the SSE events. These shapes must not change when the queue behind them changes.
 */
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
    for (let i = 0; i < 400; i++) {
        if (await check()) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error('condition not met in time');
}

const request = { content: 'text', type: 'flashcard' } as any;

describe('generation contract seen by the web client', () => {
    let queue: InMemoryJobQueue;
    let service: GenerativeService;

    beforeEach(() => {
        queue = new InMemoryJobQueue();
        service = new GenerativeService(queue, { retryBackoffMs: 1 });
        sse.isClientConnected.mockReturnValue(false);
    });

    afterEach(async () => {
        await queue.stop();
    });

    it('answers the register call with the job id, a timestamp and status "register"', async () => {
        local.generateContentLocally.mockResolvedValue({ jobId: 'x', data: [] });

        const registered = await service.registerGenerateContentByLLM(request);

        expect(Object.keys(registered).sort()).toEqual(['jobId', 'status', 'timestamp']);
        expect(registered.status).toBe('register');
        expect(registered.jobId).toMatch(/^[0-9a-f-]{36}$/);
        expect(new Date(registered.timestamp as string).toISOString()).toBe(registered.timestamp);
    });

    it('does not make the register call wait for the LLM; polling shows "success" (running) and then "completed" with the data', async () => {
        let release!: (value: unknown) => void;
        local.generateContentLocally.mockImplementation(
            (payload: any) => new Promise(resolve => (release = () => resolve({ jobId: payload.jobId, data: [{ q: 'a' }] })))
        );

        const registered = await service.registerGenerateContentByLLM(request);
        await waitFor(async () => (await service.getJobStatus(registered.jobId, 'FLASH_CARD')).status === 'success');

        expect(await service.getJobStatus(registered.jobId, 'FLASH_CARD')).toEqual({
            jobId: registered.jobId,
            jobIndex: registered.jobId,
            status: 'success',
            data: [],
        });

        release(undefined);
        await waitFor(async () => (await service.getJobStatus(registered.jobId, 'FLASH_CARD')).status === 'completed');

        expect(await service.getJobStatus(registered.jobId, 'FLASH_CARD')).toEqual({
            jobId: registered.jobId,
            status: 'completed',
            data: [{ q: 'a' }],
        });
    });

    it('pushes the result to a connected SSE client as { ...data, type, statusCode }', async () => {
        sse.isClientConnected.mockReturnValue(true);
        local.generateContentLocally.mockImplementation(async (payload: any) => ({
            jobId: payload.jobId,
            data: { cards: [{ q: 'b' }] },
        }));

        const registered = await service.registerGenerateContentByLLM(request);

        await waitFor(() => sse.sendEvent.mock.calls.length > 0);
        expect(sse.sendEvent).toHaveBeenCalledWith(
            registered.jobId,
            { cards: [{ q: 'b' }], type: 'FLASH_CARD', statusCode: 200 },
            false
        );
    });

    it('reports a failed generation through polling as "error" and through SSE as the usual error payload', async () => {
        sse.isClientConnected.mockReturnValue(true);
        local.generateContentLocally.mockRejectedValue(new Error('provider down'));

        const registered = await service.registerGenerateContentByLLM(request);

        await waitFor(() => sse.sendEvent.mock.calls.length > 0);
        expect(sse.sendEvent).toHaveBeenCalledWith(
            registered.jobId,
            {
                message: 'An error occurred while processing your request',
                errorType: 'Error',
                statusCode: 500,
                errorDetails: 'provider down',
                status: 'error',
            },
            true
        );
        expect(await service.getJobStatus(registered.jobId, 'FLASH_CARD')).toEqual({
            jobId: registered.jobId,
            jobIndex: registered.jobId,
            status: 'error',
            data: [],
        });
    });

    it('tells an SSE client that connects after the job finished, instead of leaving it waiting', async () => {
        local.generateContentLocally.mockImplementation(async (payload: any) => ({ jobId: payload.jobId, data: [{ q: 'c' }] }));
        const registered = await service.registerGenerateContentByLLM(request);
        await waitFor(async () => (await service.getJobStatus(registered.jobId, 'FLASH_CARD')).status === 'completed');

        sse.isClientConnected.mockReturnValue(true);
        const delivered = await service.deliverIfFinished(registered.jobId);

        expect(delivered).toBe(true);
        expect(sse.sendEvent).toHaveBeenCalledWith(
            registered.jobId,
            { 0: { q: 'c' }, type: 'FLASH_CARD', statusCode: 200 },
            false
        );
    });

    it('reports a job it has never seen as not found', async () => {
        await expect(service.getJobStatus('unknown', 'FLASH_CARD')).rejects.toThrow('Job not found');
    });
});
