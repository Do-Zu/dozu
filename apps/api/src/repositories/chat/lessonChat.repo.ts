import { and, asc, desc, eq } from 'drizzle-orm';
import db from '@/libs/drizzleClient.lib';
import { lessonChatMessagesTable, TypeSelectLessonChatMessage } from '@/models/chat/lessonChat.model';

/** One lesson's conversation. */
export interface LessonChatKey {
    userId: number;
    topicId: number;
}

export type LessonChatMessage = TypeSelectLessonChatMessage;

const ofLesson = ({ userId, topicId }: LessonChatKey) =>
    and(eq(lessonChatMessagesTable.userId, userId), eq(lessonChatMessagesTable.topicId, topicId));

/** Oldest first. */
export const listLessonChatMessages = async (key: LessonChatKey): Promise<LessonChatMessage[]> =>
    db.select().from(lessonChatMessagesTable).where(ofLesson(key)).orderBy(asc(lessonChatMessagesTable.messageId));

/** The last `limit` messages, oldest first. */
export const listRecentLessonChatMessages = async (key: LessonChatKey, limit: number): Promise<LessonChatMessage[]> => {
    const rows = await db
        .select()
        .from(lessonChatMessagesTable)
        .where(ofLesson(key))
        .orderBy(desc(lessonChatMessagesTable.messageId))
        .limit(limit);
    return rows.reverse();
};

/** A question and its reply, saved together or not at all. */
export const insertLessonChatExchange = async (
    key: LessonChatKey,
    question: string,
    answer: string,
    truncated: boolean
): Promise<void> => {
    await db.insert(lessonChatMessagesTable).values([
        { ...key, role: 'user', content: question },
        { ...key, role: 'assistant', content: answer, truncated },
    ]);
};

export const deleteLessonChatMessages = async (key: LessonChatKey): Promise<void> => {
    await db.delete(lessonChatMessagesTable).where(ofLesson(key));
};
