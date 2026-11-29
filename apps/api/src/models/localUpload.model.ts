import { bigint, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { usersTable } from '@/models/user.model';

export const localUploadTable = pgTable('local_upload', {
    fileId: uuid('file_id').primaryKey(),
    ownerId: integer('owner_id').notNull().references(() => usersTable.userId, { onDelete: 'cascade' }),
    relativeFilename: text('relative_filename').notNull().unique(),
    originalName: text('original_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
