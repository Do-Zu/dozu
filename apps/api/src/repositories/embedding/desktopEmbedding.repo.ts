import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { BadRequest } from '@/core/error';
import db from '@/libs/drizzleClient.lib';
import { desktopEmbeddingsTable as table } from '@/models/embedding/desktopEmbedding.model';
import { topicsTable } from '@/models/topic/topic.model';
import type { NewEmbedding } from './embedding.repo';

const COLUMNS = {
    embeddingId: table.embeddingId,
    topicId: table.topicId,
    originContent: table.originContent,
    contentType: table.contentType,
    metadata: table.metadata,
    chunkIndex: table.chunkIndex,
    createdAt: table.createdAt,
};

const normalizedVector = (values: number[]) => {
    if (!Array.isArray(values) || values.length !== 384 || !values.every(Number.isFinite)) {
        throw new BadRequest('Expected a 384-value embedding');
    }
    const norm = Math.hypot(...values);
    if (!Number.isFinite(norm) || norm === 0) throw new BadRequest('Invalid embedding magnitude');
    return values.map(value => value / norm);
};

export const insertDesktopEmbeddings = async (data: NewEmbedding[]) => {
    const rows = data.map(row => ({ ...row, embedding: normalizedVector(row.embedding) }));
    return db.insert(table).values(rows).returning(COLUMNS);
};

export const queryDesktopEmbeddings = async ({
    queryEmbedding, topicId, ownerId, topK,
}: { queryEmbedding: number[]; topicId: number; ownerId: number; topK: number }) => {
    if (!Number.isSafeInteger(topK) || topK < 1 || topK > 100) {
        throw new BadRequest('Desktop similarity search limit must be between 1 and 100');
    }
    const query = `{${normalizedVector(queryEmbedding).join(',')}}`;
    const similarity = sql<number>`(
        SELECT greatest(-1, least(1, sum(pair.value::double precision * pair.needle)))
        FROM unnest(${table.embedding}, ${query}::real[]) AS pair(value, needle)
    )`;

    return db.select({ ...COLUMNS, similarity })
        .from(table)
        .innerJoin(topicsTable, eq(topicsTable.topicId, table.topicId))
        .where(and(eq(table.topicId, topicId), eq(topicsTable.userId, ownerId)))
        .orderBy(desc(similarity), asc(table.embeddingId))
        .limit(topK);
};
