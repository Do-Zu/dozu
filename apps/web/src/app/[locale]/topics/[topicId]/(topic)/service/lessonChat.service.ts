import { deleteRequest, getRequest } from '@/api/api';
import { ILessonChatView } from '../types/lessonChat.type';

class LessonChatService {
    public async getChat(topicId: number) {
        const response = await getRequest<null, ILessonChatView>(`/topics/${topicId}/chat`);
        if (response.status !== 'success') {
            throw new Error(response.message);
        }
        return response.data;
    }

    public async clearChat(topicId: number) {
        await deleteRequest(`/topics/${topicId}/chat`);
    }

    /** The reply is streamed with `fetch`. The Desktop build replaces the `process.env` expression with its address. */
    public streamUrl(topicId: number) {
        return `${process.env.NEXT_PUBLIC_API_STREAM_SSE_URL}/api/topics/${topicId}/chat/stream`;
    }
}

export const lessonChatService = new LessonChatService();
