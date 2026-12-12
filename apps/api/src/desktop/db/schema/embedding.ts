import { sql } from 'drizzle-orm';
import { pgTable, serial, integer, text, timestamp, vector, jsonb, index, varchar } from 'drizzle-orm/pg-core';
import { topicsTable } from '@/models/topic/topic.model';
import type { TypeMetaDataChunkEmbed } from '@/models/embedding/embedding.model';

/** Dimensions of the multilingual MiniLM model (ADR 0006). */
export const EMBEDDING_DIMENSIONS = 384;

/**
 * Desktop `embeddings`: the Website table plus
 * - `embedding_model`, the model that made each vector (`TextEmbedder.modelKey`). Search compares only vectors of the
 *   current model, and a model change is re-embedded in the background (ADR 0006);
 * - `embedded_text`, the exact text that was embedded, so it can be re-embedded without the source file.
 *
 * No vector index: search is exact, limited to one topic (ADR 0006). When pgvector uses an approximate (HNSW) index,
 * the topic filter is applied to the neighbours the index found, so a small topic can get fewer than k results.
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
        embeddedText: text('embedded_text').notNull(),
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
        topicIdIdx: index('embeddings_topic_id_idx').on(table.topicId),
    })
);
