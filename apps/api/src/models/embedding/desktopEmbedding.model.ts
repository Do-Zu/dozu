import { integer, jsonb, pgTable, real, serial, timestamp, varchar } from 'drizzle-orm/pg-core';
import { topicsTable } from '@/models/topic/topic.model';
import type { TypeMetaDataChunkEmbed } from './embedding.model';

export const desktopEmbeddingsTable = pgTable('desktop_embeddings', {
    embeddingId: serial('embedding_id').primaryKey(),
    topicId: integer('topic_id').notNull().references(() => topicsTable.topicId, { onDelete: 'cascade' }),
    embedding: real('embedding').array().notNull(),
    originContent: jsonb('origin_content').notNull().$type<TypeMetaDataChunkEmbed>(),
    contentType: varchar('content_type', { length: 50 }).notNull(),
    metadata: jsonb('metadata').notNull().default({}),
    chunkIndex: integer('chunk_index').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
