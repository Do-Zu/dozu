import { describe, expect, it } from 'vitest';
import { mapResultDetail } from '../quizResult.utils';
import { IQuizResultDetail } from '../quizPlay.types';

const row = (questionId: number, patch: Partial<IQuizResultDetail['questions'][number]>) => ({
    questionId,
    questionText: `Question ${questionId}`,
    choices: ['Paris', '', 'Rome'],
    correctIndex: 2,
    questionType: 'Multiple Choice',
    explain: null,
    userAnswerCorrect: false,
    userAnswerIndex: null,
    userAnswerText: null,
    ...patch,
});

const detail = (patch: Partial<IQuizResultDetail> = {}): IQuizResultDetail => ({
    quizResultId: 5,
    quizId: 4,
    name: 'Smart mix',
    type: 'smart',
    correctAnswersCount: 1,
    questionsCount: 10,
    answeredCount: 2,
    timeReviewed: '2026-12-25T03:00:00.000Z',
    finishedAt: null,
    questions: [
        row(1, { userAnswerCorrect: true, userAnswerIndex: 2 }),
        row(2, { questionType: 'Free Response', choices: ['Rome'], correctIndex: 0, userAnswerText: 'Milan' }),
    ],
    ...patch,
});

describe('the results of a past quiz', () => {
    it('gives the score out of the planned questions and each answer in words', () => {
        const result = mapResultDetail(detail());

        expect(result).toMatchObject({
            type: 'smart',
            name: 'Smart mix',
            correct: 1,
            total: 10,
            answered: 2,
            reviewedAt: '2026-12-25T03:00:00.000Z',
        });
        expect(result.items[0]).toMatchObject({
            correct: true,
            answerIndex: 2,
            answerText: 'Rome',
            correctText: 'Rome',
        });
        expect(result.items[1]).toMatchObject({
            correct: false,
            answerIndex: null,
            answerText: 'Milan',
            correctText: 'Rome',
        });
        expect(result.items[0].question).toEqual({
            questionId: 1,
            questionText: 'Question 1',
            choices: ['Paris', '', 'Rome'],
            correctIndex: 2,
            questionType: 'Multiple Choice',
            explain: null,
            hint: null,
        });
    });

    it('reads a quiz made before types were stored, whose typed answers were not kept', () => {
        const result = mapResultDetail(
            detail({ type: null, name: 'Quiz of Monday', questions: [row(1, { questionType: 'Free Response' })] }),
        );

        expect(result).toMatchObject({ type: null, name: 'Quiz of Monday' });
        expect(result.items[0].answerText).toBeNull();
    });
});
