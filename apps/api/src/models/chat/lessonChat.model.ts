import { boolean, index, integer, pgTable, serial, text, timestamp, varchar } from 'drizzle-orm/pg-core';
import { topicsTable } from '../topic/topic.model';
import { usersTable } from '../user.model';

export type LessonChatRole = 'user' | 'assistant';

/** The one saved conversation of a lesson (topic): a row per message, in `message_id` order. */
export const lessonChatMessagesTable = pgTable(
    'lesson_chat_messages',
    {
        messageId: serial('message_id').primaryKey(),
        userId: integer('user_id')
            .notNull()
            .references(() => usersTable.userId, { onDelete: 'cascade' }),
        topicId: integer('topic_id')
            .notNull()
            .references(() => topicsTable.topicId, { onDelete: 'cascade' }),
        role: varchar('role', { length: 16 }).$type<LessonChatRole>().notNull(),
        content: text('content').notNull(),
        /** A reply that stopped at the model's output limit. */
        truncated: boolean('truncated').notNull().default(false),
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    },
    table => ({
        lessonIdx: index('lesson_chat_messages_lesson_idx').on(table.userId, table.topicId, table.messageId),
    })
);

export type TypeSelectLessonChatMessage = typeof lessonChatMessagesTable.$inferSelect;
export type TypeInsertLessonChatMessage = typeof lessonChatMessagesTable.$inferInsert;
