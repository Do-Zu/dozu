import { AxiosError } from 'axios';
import { deleteRequest, getRequest, patchRequest, postRequest } from '@/api/api';
import { readProviderRequestError } from '@/utils/ai/providerErrors';
import {
    LessonBoardRequestError,
    type AnswerResult,
    type AnswerReveal,
    type BoardOverview,
    type MakeBoardBody,
    type MakeOutcome,
    type SaveBoardBody,
} from '../types/lessonBoard.type';

/** The calls of one lesson's board. A failed call throws a `LessonBoardRequestError` that carries the Local Service's code. */
async function call<T>(work: () => Promise<{ status: string; message: string; data: T }>): Promise<T> {
    try {
        const response = await work();
        if (response.status !== 'success') throw new LessonBoardRequestError(response.message);
        return response.data;
    } catch (error) {
        if (error instanceof LessonBoardRequestError) throw error;
        if (error instanceof AxiosError && error.code === 'ERR_CANCELED') throw error;
        const read = readProviderRequestError(error, error instanceof Error ? error.message : 'The request failed');
        throw new LessonBoardRequestError(read.message, read.status, read.errorCode);
    }
}

const base = (topicId: number) => `/topics/${topicId}/board`;

export const lessonBoardService = {
    overview: (topicId: number) => call(() => getRequest<null, BoardOverview>(base(topicId))),

    make: (topicId: number, body: MakeBoardBody, signal: AbortSignal) =>
        call(() => postRequest<MakeBoardBody, MakeOutcome>(base(topicId), body, { signal })),

    save: (topicId: number, body: SaveBoardBody) =>
        call(() => patchRequest<SaveBoardBody, { updatedAt: string }>(base(topicId), body)),

    checkAnswer: (topicId: number, answer: string, signal: AbortSignal) =>
        call(() => postRequest<{ answer: string }, AnswerResult>(`${base(topicId)}/answers`, { answer }, { signal })),

    reveal: (topicId: number) =>
        call(() => postRequest<null, { answer: AnswerReveal }>(`${base(topicId)}/reveal`, null)),

    remove: async (topicId: number) => {
        try {
            await deleteRequest(base(topicId));
        } catch (error) {
            const read = readProviderRequestError(error, 'The board could not be removed');
            throw new LessonBoardRequestError(read.message, read.status, read.errorCode);
        }
    },
};

export type LessonBoardApi = typeof lessonBoardService;
