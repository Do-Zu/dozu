import { getRequest, postRequest } from '@/api/api';
import gamificationService from '@/services/gamification/gamification.service';
import { METHOD_LEARNING } from '@/utils/constants/method';
import {
    IAnswerCheck,
    IAnswerCheckInput,
    INextQuiz,
    IQuizCounts,
    IQuizHistoryRow,
    IQuizResultDetail,
    ISaveAnswerBody,
    ISavedAnswer,
    LessonQuizType,
    QuizLength,
} from './quizPlay.types';
import { createSaveQueue } from './saveQueue.store';

export const quizPlayApi = {
    async next(topicId: number, type: LessonQuizType, length: QuizLength) {
        const url = `/quiz/next?topicId=${topicId}&type=${type}&length=${length}`;
        return (await getRequest<unknown, INextQuiz>(url)).data;
    },

    async counts(topicId: number) {
        return (await getRequest<unknown, IQuizCounts>(`/quiz/counts?topicId=${topicId}`)).data;
    },

    async saveAnswer(body: ISaveAnswerBody) {
        return (await postRequest<ISaveAnswerBody, ISavedAnswer>('/quiz/answers', body)).data;
    },

    async history(topicId: number) {
        return (await getRequest<unknown, IQuizHistoryRow[]>(`/quiz/history?topicId=${topicId}`)).data;
    },

    async resultDetail(quizResultId: number) {
        return (await getRequest<unknown, IQuizResultDetail>(`/quiz/history/${quizResultId}`)).data;
    },

    async checkAnswer(input: IAnswerCheckInput) {
        const { data } = await postRequest<unknown, IAnswerCheck>('/feynman/compare/similarity', {
            ...input,
            method: METHOD_LEARNING.QUIZ,
            // Required by the endpoint but not read by it; a lesson may have no material to name here.
            type: METHOD_LEARNING.QUIZ,
        });
        if (typeof data?.isCorrect !== 'boolean') throw new Error('The answer check gave no verdict');
        return data;
    },
};

export type QuizPlayApi = typeof quizPlayApi;

/**
 * The Local Service records points and lesson progress for a finished quiz itself; only the streak is left to the
 * client.
 */
export const createQuizSaveQueue = () =>
    createSaveQueue({ save: quizPlayApi.saveAnswer, onQuizFinished: () => gamificationService.updateStreak() });

/** One for the whole app, so answers still unsaved when the Learner leaves a lesson are not forgotten. */
export const quizSaveQueue = createQuizSaveQueue();
