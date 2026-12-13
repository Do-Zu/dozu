import { pgTable, serial, integer, timestamp, boolean, doublePrecision, varchar } from 'drizzle-orm/pg-core';
import { topicsTable } from '@/models/topic/topic.model';

/** The study sessions of a week the Learner has saved. A week with none here is generated afresh. */
export const schedulesTable = pgTable('schedules', {
  id: serial('id').primaryKey(),
  topicId: integer('topic_id')
    .notNull()
    .references(() => topicsTable.topicId, { onDelete: 'cascade' }),
  startTime: timestamp('start_time', { withTimezone: true }).notNull(),
  endTime: timestamp('end_time', { withTimezone: true }).notNull(),
  percentComplete: doublePrecision('percent_complete').default(0),
  completed: boolean('completed').default(false),
  rescheduled: boolean('rescheduled').default(false),
  type: varchar('type', { length: 50 }).notNull().default('flashcard'),
  priority: doublePrecision('priority').notNull().default(0),
  amountItem: integer('amount_item').notNull().default(1),
});
