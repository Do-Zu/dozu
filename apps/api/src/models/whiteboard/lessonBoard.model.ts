import { integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { topicsTable } from '../topic/topic.model';
import { usersTable } from '../user.model';

/** The version of the shape stored in `board`, `learner_items` and `progress`. A board in another format is discarded, never guessed at. */
export const LESSON_BOARD_FORMAT = 1;

export type LessonBoardStep = 'board' | 'explain' | 'result';

/**
 * The one unfinished whiteboard of a lesson (topic), docs/lesson-whiteboard.md, "Data and session models". At most one
 * row per Learner and lesson; finished boards are not kept. The JSON columns are written and read by the board service
 * only, which validates every piece that comes from the web client.
 */
export const lessonBoardsTable = pgTable(
    'lesson_boards',
    {
        boardId: serial('board_id').primaryKey(),
        userId: integer('user_id')
            .notNull()
            .references(() => usersTable.userId, { onDelete: 'cascade' }),
        topicId: integer('topic_id')
            .notNull()
            .references(() => topicsTable.topicId, { onDelete: 'cascade' }),
        format: integer('format').notNull().default(LESSON_BOARD_FORMAT),
        /** Video start and end in seconds, or PDF page and selected text. */
        passage: jsonb('passage').notNull(),
        kind: varchar('kind', { length: 16 }).notNull(),
        confusion: text('confusion').notNull().default(''),
        /** The checked board from the AI, with its hidden idea. */
        board: jsonb('board').notNull(),
        /** Text, shapes, arrows, marker strokes and moved parts. */
        learnerItems: jsonb('learner_items').notNull().default({}),
        /** Typed answers with their verdicts, whether the answer was shown, and the typed draft. */
        progress: jsonb('progress').notNull().default({}),
        /** Questions and answers about this board (step 4). */
        messages: jsonb('messages').notNull().default([]),
        step: varchar('step', { length: 16 }).$type<LessonBoardStep>().notNull().default('board'),
        /** Empty until a review card is saved (step 5): prevents saving the same card twice. */
        cardId: integer('card_id'),
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    },
    table => ({
        lessonIdx: uniqueIndex('lesson_boards_lesson_idx').on(table.userId, table.topicId),
    })
);

export type TypeSelectLessonBoard = typeof lessonBoardsTable.$inferSelect;
export type TypeInsertLessonBoard = typeof lessonBoardsTable.$inferInsert;
