export type LessonChatRole = 'user' | 'assistant';

export type LessonChatSourceKind = 'video' | 'pdf';

/** `GET /topics/:topicId/chat`. */
export interface ILessonChatView {
    /** False for a lesson that is not a YouTube video or a PDF with text. */
    available: boolean;
    sourceKind: LessonChatSourceKind | null;
    /** Whether an AI provider and model are set up to answer. */
    providerReady: boolean;
    messages: Array<{
        messageId: number;
        role: LessonChatRole;
        content: string;
        /** A reply that stopped at the model's length limit. */
        truncated?: boolean;
        createdAt: string;
    }>;
}
