/* eslint-disable @typescript-eslint/naming-convention */
import { describe, expect, it, vi } from 'vitest';
import { buildStreamBody, createGenerateStream } from '@/hooks/generate/generateStream';
import type { GenerateStreamCallbacks } from '@/hooks/generate/generateStream';
import { buildQuestionRequest, buildReviewRequest } from '../feynmanRequests';
import { validateFeynmanQuestion } from '../validateFeynman';
import type { IFeynmanResponseQuestion } from '../types';

const URL = 'http://local/api/generate/v4/stream';
const packet = (p: object) => `data: ${JSON.stringify(p)}\n\n`;
const delta = (data: string) => packet({ status: 'connected', data });

const QUESTION: IFeynmanResponseQuestion = {
    questions: [{ content: 'Why do leaves look green?' }],
    hints: ['Think of a filter'],
    detectedGaps: [{ word: 'chlorophyll', suggestion: 'Explain it as a pigment' }],
};

function sseResponse(chunks: string[], { end = true, signal }: { end?: boolean; signal?: AbortSignal } = {}) {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
        start(controller) {
            chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
            if (end) controller.close();
            signal?.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')));
        },
    });
    return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

function feynmanStream(
    answer: (signal?: AbortSignal) => Response,
    callbacks: GenerateStreamCallbacks<IFeynmanResponseQuestion> = {},
) {
    const fetchFn = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => answer(init?.signal ?? undefined));
    const stream = createGenerateStream<IFeynmanResponseQuestion>({
        url: URL,
        fetch: fetchFn as unknown as typeof fetch,
        callbacks: () => ({ validateGeneratedData: validateFeynmanQuestion, ...callbacks }),
    });
    return { stream, fetchFn };
}

describe('the Feynman requests', () => {
    it('ask the v4 stream for the question with no `method` (the v3 job flow sent method "text")', () => {
        const body = buildStreamBody(buildQuestionRequest('front: Photosynthesis'));

        expect(body).toEqual({ content: 'front: Photosynthesis', type: 'feynman_question', options: undefined });
        expect(Object.keys(JSON.parse(JSON.stringify(body)))).toEqual(['content', 'type']);
    });

    it('ask for the review with the explanation, the questions and the lesson text as separate fields', () => {
        const body = buildStreamBody(buildReviewRequest('Leaves have a green pigment.', QUESTION, 'front: Leaves'));

        expect(body).toEqual({
            content: 'Leaves have a green pigment.',
            type: 'feynman_review',
            options: {
                feynmanReviewOptions: { questions: ['Why do leaves look green?'], lessonText: 'front: Leaves' },
            },
        });
    });

    it('send no hint or gap: those were written by the AI, not by the Learner', () => {
        const sent = JSON.stringify(buildStreamBody(buildReviewRequest('idk', QUESTION, 'front: Leaves')));

        expect(sent).not.toContain('Think of a filter');
        expect(sent).not.toContain('chlorophyll');
    });

    it('still builds a review request when no question was generated', () => {
        const request = buildReviewRequest('My text', null, '');

        expect(request.content).toBe('My text');
        expect(request.options?.feynmanReviewOptions?.questions).toEqual([]);
    });
});

describe('a Feynman question over the v4 stream', () => {
    it('keeps the question and the gap as the reply: the whole object, whatever the chunk boundaries', async () => {
        const json = JSON.stringify(QUESTION);
        const onSuccess = vi.fn();
        const { stream, fetchFn } = feynmanStream(
            () =>
                sseResponse([
                    packet({ status: 'connected' }),
                    delta('```json\n' + json.slice(0, 30)),
                    delta(json.slice(30, 90)),
                    delta(json.slice(90) + '\n```'),
                    packet({ status: 'completed' }),
                ]),
            { onSuccess },
        );

        await stream.execute(buildQuestionRequest('front: a'));

        expect(fetchFn).toHaveBeenCalledTimes(1);
        expect(stream.getState().status).toBe('completed');
        expect(stream.getState().data).toEqual(QUESTION);
        expect(onSuccess).toHaveBeenCalledTimes(1);
        expect(onSuccess).toHaveBeenCalledWith(QUESTION);
        // After completion nothing overwrites the reply: the state is final.
        expect(stream.getState().data).toEqual(QUESTION);
    });

    it('turns a reply with no usable question into an invalid_output error and does not call onSuccess', async () => {
        const onSuccess = vi.fn();
        const onError = vi.fn();
        const { stream } = feynmanStream(
            () => sseResponse([delta('{"questions":[],"hints":[],"detectedGaps":[]}'), packet({ status: 'completed' })]),
            { onSuccess, onError },
        );

        await stream.execute(buildQuestionRequest('front: a'));

        expect(onSuccess).not.toHaveBeenCalled();
        expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'invalid_output' }));
        expect(stream.getState().status).toBe('error');
    });

    it('reports a Provider error with its code and never retries by itself', async () => {
        const onError = vi.fn();
        const { stream, fetchFn } = feynmanStream(
            () => sseResponse([packet({ status: 'error', message: 'Rate limited', code: 'usage_limit' })]),
            { onError },
        );

        await stream.execute(buildQuestionRequest('front: a'));
        await new Promise((resolve) => setTimeout(resolve, 10));

        expect(onError).toHaveBeenCalledWith({ message: 'Rate limited', code: 'usage_limit' });
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it('retry sends the same question request once more, only when asked', async () => {
        const { stream, fetchFn } = feynmanStream(() =>
            sseResponse([packet({ status: 'error', message: 'Down', code: 'provider_error' })]),
        );

        await stream.execute(buildQuestionRequest('front: a'));
        await stream.retry();

        expect(fetchFn).toHaveBeenCalledTimes(2);
        expect(JSON.parse(String(fetchFn.mock.calls[1][1]?.body))).toEqual({ content: 'front: a', type: 'feynman_question' });
    });

    it('stop ends the generation, keeps the text and does not report an error', async () => {
        const onStop = vi.fn();
        const onError = vi.fn();
        const { stream } = feynmanStream((signal) => sseResponse([delta('{"questions":[')], { end: false, signal }), {
            onStop,
            onError,
        });

        const done = stream.execute(buildQuestionRequest('front: a'));
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(stream.isRunning()).toBe(true);
        stream.stop();
        await done;

        expect(stream.getState()).toMatchObject({ status: 'stopped', text: '{"questions":[', data: null, error: null });
        expect(onStop).toHaveBeenCalledTimes(1);
        expect(onError).not.toHaveBeenCalled();
    });
});
