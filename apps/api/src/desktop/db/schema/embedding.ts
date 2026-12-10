import { sql } from 'drizzle-orm';
import { pgTable, serial, integer, timestamp, vector, jsonb, index, varchar } from 'drizzle-orm/pg-core';
import { topicsTable } from '@/models/topic/topic.model';
import type { TypeMetaDataChunkEmbed } from '@/models/embedding/embedding.model';

/** Dimensions of the multilingual MiniLM model (ADR 0006). */
export const EMBEDDING_DIMENSIONS = 384;

/**
 * Desktop `embeddings`: the Website table plus `embedding_model`, the model that made each
 * vector, so a model change can be detected and re-embedded (ADR 0006).
 */
export const embeddingsTable = pgTable(
    'embeddings',
    {
        embeddingId: serial('embedding_id').primaryKey(),
        topicId: integer('topic_id')
            .notNull()
            .references(() => topicsTable.topicId, { onDelete: 'cascade' }),
        embedding: vector('embedding', { dimensions: EMBEDDING_DIMENSIONS }).notNull(),
        embeddingModel: varchar('embedding_model', { length: 100 }).notNull(),
        originContent: jsonb('origin_content').notNull().$type<TypeMetaDataChunkEmbed>(),
        contentType: varchar('content_type', { length: 50 }).notNull(),
        metadata: jsonb('metadata')
            .notNull()
            .default(sql`'{}'::jsonb`),
        chunkIndex: integer('chunk_index').notNull().default(0),
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    },
    table => ({
        embeddingIdx: index('embedding_vector_idx').using('hnsw', table.embedding.op('vector_cosine_ops')),
        topicIdIdx: index('embeddings_topic_id_idx').on(table.topicId),
    })
);
