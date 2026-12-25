import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getRequest, postRequest } from '@/api/api';
import gamificationService from '@/services/gamification/gamification.service';
import { createQuizSaveQueue, quizPlayApi } from '../quizPlay.service';
import { ISaveAnswerBody } from '../quizPlay.types';

vi.mock('@/api/api', () => ({ getRequest: vi.fn(), postRequest: vi.fn() }));
vi.mock('@/services/gamification/gamification.service', () => ({ default: { updateStreak: vi.fn() } }));

const envelope = (data: unknown) => ({ status: 'success' as const, message: 'Success', code: 200, data });

const body: ISaveAnswerBody = {
    quizKey: 'key',
    topicId: 7,
    type: 'smart',
    questionsCount: 1,
    answer: { questionId: 3, correct: true, userAnswerIndex: 0, confidence: 2 },
};

beforeEach(() => void vi.resetAllMocks());

describe('the lesson quiz API client', () => {
    it.each([
        [() => quizPlayApi.next(7, 'weak', 'all'), '/quiz/next?topicId=7&type=weak&length=all'],
        [() => quizPlayApi.counts(7), '/quiz/counts?topicId=7'],
        [() => quizPlayApi.history(7), '/quiz/history?topicId=7'],
        [() => quizPlayApi.resultDetail(12), '/quiz/history/12'],
    ])('reads the data out of the envelope (%#)', async (call, url) => {
        vi.mocked(getRequest).mockResolvedValue(envelope({ some: 'data' }));

        await expect(call()).resolves.toEqual({ some: 'data' });
        expect(getRequest).toHaveBeenCalledWith(url);
    });

    it('posts one answer', async () => {
        vi.mocked(postRequest).mockResolvedValue(envelope({ quizId: 1, quizResultId: 2, finished: false }));

        await expect(quizPlayApi.saveAnswer(body)).resolves.toEqual({ quizId: 1, quizResultId: 2, finished: false });
        expect(postRequest).toHaveBeenCalledWith('/quiz/answers', body);
    });

    const check = { topicId: 7, question: 'Why?', questionType: 'Free Response', pattern: 'so', query: 'because' };

    it('asks the answer check', async () => {
        const result = { similarityAnswer: 0.9, score: 4, maxScore: 4, isCorrect: true };
        vi.mocked(postRequest).mockResolvedValue(envelope(result));

        await expect(quizPlayApi.checkAnswer(check)).resolves.toEqual(result);
        // the endpoint refuses a call without `type`, which a lesson with no material could not name
        expect(postRequest).toHaveBeenCalledWith('/feynman/compare/similarity', {
            ...check,
            method: 'quiz',
            type: 'quiz',
        });
    });

    it('fails the check when the reply has no verdict', async () => {
        vi.mocked(postRequest).mockResolvedValue(envelope(undefined));

        await expect(quizPlayApi.checkAnswer(check)).rejects.toThrow();
    });
});

describe('the save queue of the app', () => {
    it('updates only the streak when a quiz is finished', async () => {
        vi.mocked(postRequest).mockResolvedValue(envelope({ quizId: 1, quizResultId: 2, finished: true }));
        const queue = createQuizSaveQueue();

        queue.push(body);
        await queue.whenIdle(100);

        expect(gamificationService.updateStreak).toHaveBeenCalledTimes(1);
        expect(vi.mocked(postRequest).mock.calls.map(([url]) => url)).toEqual(['/quiz/answers']);
    });
});
