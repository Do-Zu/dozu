import { vi } from 'vitest';
import { INextQuestion, INextQuiz, ISaveAnswerBody } from '../quizPlay.types';
import type { QuizPlayApi } from '../quizPlay.service';
import { createQuizSession, IQuizSessionConfig, QuizSession } from '../quizSession.store';

export const question = (questionId: number, patch: Partial<INextQuestion> = {}): INextQuestion => ({
    questionId,
    topicId: 7,
    questionText: `Question ${questionId}`,
    choices: ['right', 'wrong', '', 'other'],
    correctIndex: 0,
    questionType: 'Multiple Choice',
    explain: 'because',
    hint: 'a hint',
    createdAt: null,
    ...patch,
});

export const blank = (questionId: number, patch: Partial<INextQuestion> = {}) =>
    question(questionId, { questionType: 'Fill in the blank', choices: ['The cell'], ...patch });

export const free = (questionId: number) =>
    question(questionId, { questionType: 'Free Response', choices: ['A suggested answer'] });

export const reply = (questions: INextQuestion[], patch: Partial<INextQuiz> = {}): INextQuiz => ({
    type: 'smart',
    questions,
    hasQuestions: true,
    nextReview: null,
    ...patch,
});

export function memory(initial: Record<string, string> = {}) {
    const values = { ...initial };
    return {
        values,
        getItem: (key: string) => values[key] ?? null,
        setItem: (key: string, value: string) => void (values[key] = value),
    };
}

/** A session on a lesson whose next quiz is `questions`, with what it asked for and what it queued. */
export function setup(
    questions: INextQuestion[] = [question(1), question(2)],
    patch: Partial<IQuizSessionConfig> = {},
) {
    const sent: ISaveAnswerBody[] = [];
    const api = {
        next: vi.fn<QuizPlayApi['next']>(async () => reply(questions)),
        checkAnswer: vi.fn(async () => ({ similarityAnswer: 1, score: 4, maxScore: 4, isCorrect: true })),
    };
    const queue = {
        push: vi.fn((body: ISaveAnswerBody) => void sent.push(body)),
        whenIdle: vi.fn<(maxMs: number) => Promise<boolean>>(async () => true),
    };
    let keys = 0;
    const session = createQuizSession({
        topicId: 7,
        api,
        queue,
        storage: memory(),
        randomKey: () => `key-${++keys}`,
        ...patch,
    });
    return { session, api, queue, sent };
}

export const inQuestion = (session: QuizSession) => {
    const state = session.getSnapshot();
    if (state.phase !== 'question') throw new Error(`not on a question but ${state.phase}`);
    return state;
};

export const inResults = (session: QuizSession) => {
    const state = session.getSnapshot();
    if (state.phase !== 'results') throw new Error(`not on the results but ${state.phase}`);
    return state;
};
