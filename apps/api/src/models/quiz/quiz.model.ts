import { pgTable, serial, integer, text, varchar } from 'drizzle-orm/pg-core';
import { topicsTable } from '@/models/topic/topic.model';

export const quizzesTable = pgTable('quizzes', {
  quizId: serial('quiz_id').primaryKey(),
  topicId: integer('topic_id')
    .notNull()
    .references(() => topicsTable.topicId, { onDelete: 'cascade' }),
  name: text('name'),
  description: text('description'),
  // The quiz type the Learner chose; null for quizzes made before it was recorded.
  type: varchar('type'),
  // Made by the client for each quiz, so that a repeated first answer finds the quiz instead of making another.
  clientKey: text('client_key').unique(),
});
