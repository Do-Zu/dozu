import { pgTable, serial, integer, varchar, text, timestamp } from 'drizzle-orm/pg-core';
import { usersTable } from '@/models/user.model';
import { packagesTable } from '@/models/package/package.model';

/**
 * Desktop `topics`: the Website table without `class_id` (classes do not exist in the
 * Desktop App, ADR 0001). Table and column names are unchanged, so repositories keep working.
 */
export const topicsTable = pgTable('topics', {
    topicId: serial('topic_id').primaryKey(),
    packageId: integer('package_id').references(() => packagesTable.id, { onDelete: 'set null' }),
    userId: integer('user_id')
        .notNull()
        .references(() => usersTable.userId, { onDelete: 'cascade' }),
    name: varchar('name', { length: 255 }).notNull(),
    description: text('description').notNull().default(''),
    imageUrl: text('image_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
