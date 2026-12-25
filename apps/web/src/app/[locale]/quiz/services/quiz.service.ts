import { getRequest } from '@/api/api';
import { QuestionHealthData } from '@/app/[locale]/topics/[topicId]/(topic)/components/quiz/types/questionHealth.type';
import { ApiResponse } from '@/api/type';

export const quizService = {
    /** Every question of the topic. */
    generateQuiz: async (topicId: string) => {
        const response = await getRequest(`/quiz/generate?topicId=${topicId}&type=initial`);
        return response;
    },

    getQuizHistory: async (topicId: string) => {
        const response = await getRequest(`/quiz/history?topicId=${topicId}`);
        return response;
    },

    getQuestionHealth: async (topicId: number | string): Promise<ApiResponse<QuestionHealthData>> => {
        return getRequest<ApiResponse<QuestionHealthData>, QuestionHealthData>(`/questions/health?topicId=${topicId}`);
    },
};
