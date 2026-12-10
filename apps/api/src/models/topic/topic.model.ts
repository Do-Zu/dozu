import { pgTable, serial, integer, varchar, text, timestamp, vector } from 'drizzle-orm/pg-core';
import { usersTable } from '@/models/user.model'; // adjust path as needed
import { packagesTable } from '../package/package.model';

export const topicsTable = pgTable('topics', {
    topicId: serial('topic_id').primaryKey(),
    // package id can be NULL
    packageId: integer('package_id').references(() => packagesTable.id, {
        onDelete: 'set null',
    }),
    userId: integer('user_id')
        .notNull()
        .references(() => usersTable.userId, { onDelete: 'cascade' }),
    name: varchar('name', { length: 255 }).notNull(),
    description: text('description').notNull().default(''),
    imageUrl: text('image_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
