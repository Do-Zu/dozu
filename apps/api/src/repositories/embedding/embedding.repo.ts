import db, { usesDesktopDatabase } from '@/libs/drizzleClient.lib';
import { and, asc, eq, gt, ne, sql, type SQL } from 'drizzle-orm';
import { embeddingsTable as websiteEmbeddingsTable, TypeMetaDataChunkEmbed } from '@/models/embedding/embedding.model';
import { embeddingsTable as desktopEmbeddingsTable } from '@/desktop/db/schema/embedding';

/**
 * Vectors and their search (ADR 0006, ADR 0008).
 *
 * The Desktop App's `embeddings` table also records the model that made each vector and the text it was made from
 * (src/desktop/db/schema/embedding.ts); the Website's table has neither. Every method works on both: on the Website
 * `embeddingModel` and `embeddedText` are not stored, search is not limited to a model, and nothing is re-embedded.
 */

/** One vector to store. `embeddingModel` is the embedder's `modelKey`, `embeddedText` the exact text it embedded. */
export type NewEmbedding = {
    topicId: number;
    embedding: number[];
    embeddingModel: string;
    embeddedText: string;
    originContent: TypeMetaDataChunkEmbed;
    contentType: string;
    metadata: unknown;
    chunkIndex: number;
};

export interface ReturnColumnEmbedding {
    embeddingId: number;
    topicId: number;
    contentType: string;
    originContent: TypeMetaDataChunkEmbed;
    metadata: unknown;
    createdAt: Date;
}

export interface IReturnItemQuery extends ReturnColumnEmbedding {
    similarity: number;
}

export interface SimilarEmbedding extends IReturnItemQuery {
    chunkIndex: number;
    /** The passage that matched. Asked for with `withText`; the Website table does not keep it. */
    embeddedText?: string;
}

/** A stored vector whose model is not the current one, with the text to embed again. */
export interface StaleEmbedding {
    embeddingId: number;
    embeddedText: string;
}

/** What replaces one stored row: its text cut into passages (usually just one), each with its new vector. */
export interface ReembeddedRow {
    embeddingId: number;
    passages: Array<{ text: string; embedding: number[] }>;
}

/** `originContent` for one passage of a row: a transcript row holds its text, a PDF row the text's length. */
const contentOf = (origin: TypeMetaDataChunkEmbed, text: string): TypeMetaDataChunkEmbed => {
    if (origin.type === 'text') return { ...origin, content: text };
    if (origin.type === 'object') return { ...origin, content: { ...(origin.content as object), charCount: [...text].length } };
    return origin;
};

const DEFAULT_TOP_K = 5;

/**
 * Rows per INSERT statement. A row binds 8 parameters (PostgreSQL allows 65,535 per statement) and its vector is
 * ~4 KB of text, so 200 rows keep each statement under 1 MB while a whole PDF still takes few round trips.
 */
export const INSERT_BATCH_SIZE = 200;

const vectorLiteral = (vector: number[]): string => JSON.stringify(vector);

class EmbeddingRepo {
    /**
     * Stores the vectors, INSERT_BATCH_SIZE rows per statement, all in one transaction: a source is stored whole or
     * not at all. Embed before calling this; nothing slow may run inside the transaction (ADR 0008).
     */
    public async insertEmbeddingsBatch(data: NewEmbedding[]): Promise<ReturnColumnEmbedding[]> {
        if (data.length === 0) return [];
        const table = this.table();
        return db.transaction(async tx => {
            const stored: ReturnColumnEmbedding[] = [];
            for (let start = 0; start < data.length; start += INSERT_BATCH_SIZE) {
                const rows = await tx
                    .insert(table)
                    // Rows carry embeddingModel and embeddedText; the Website table has no such columns and drizzle
                    // writes only the columns the table has.
                    .values(data.slice(start, start + INSERT_BATCH_SIZE) as Array<typeof desktopEmbeddingsTable.$inferInsert>)
                    .returning({
                        embeddingId: table.embeddingId,
                        topicId: table.topicId,
                        contentType: table.contentType,
                        originContent: table.originContent,
                        metadata: table.metadata,
                        createdAt: table.createdAt,
                    });
                stored.push(...rows);
            }
            return stored;
        });
    }

    /**
     * The topK places of one topic closest to `queryEmbedding` by cosine distance, closest first. A place is what a
     * result points back to, a PDF page or a transcript time (`metadata`); it has one vector per passage, and only the
     * closest is returned, so one long page cannot fill the results. The search is exact: every vector of the topic is
     * compared (there is no approximate index on the desktop table). On the desktop only vectors made by
     * `embeddingModel` are compared, as vectors of different models are not comparable; rows still waiting to be
     * re-embedded are left out until they are.
     */
    public async findSimilarEmbeddings({
        queryEmbedding,
        topicId,
        embeddingModel,
        topK = DEFAULT_TOP_K,
        withText = false,
    }: {
        queryEmbedding: number[];
        topicId: number;
        embeddingModel: string;
        topK?: number;
        withText?: boolean;
    }): Promise<SimilarEmbedding[]> {
        return this.search(queryEmbedding, topK, embeddingModel, topicId, withText);
    }

    /** Desktop only (the Website records no model): how many vectors were made by another model than `embeddingModel`. */
    public async countStale(embeddingModel: string): Promise<number> {
        if (!usesDesktopDatabase()) return 0;
        const [row] = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(desktopEmbeddingsTable)
            .where(ne(desktopEmbeddingsTable.embeddingModel, embeddingModel));
        return row?.count ?? 0;
    }

    /** Desktop only: up to `limit` vectors made by another model, after `afterId`, in id order. */
    public async findStale(embeddingModel: string, afterId: number, limit: number): Promise<StaleEmbedding[]> {
        if (!usesDesktopDatabase()) return [];
        return db
            .select({ embeddingId: desktopEmbeddingsTable.embeddingId, embeddedText: desktopEmbeddingsTable.embeddedText })
            .from(desktopEmbeddingsTable)
            .where(and(ne(desktopEmbeddingsTable.embeddingModel, embeddingModel), gt(desktopEmbeddingsTable.embeddingId, afterId)))
            .orderBy(asc(desktopEmbeddingsTable.embeddingId))
            .limit(limit);
    }

    /**
     * Desktop only: replaces the vectors of these rows with ones made by `embeddingModel`, in one transaction. A row
     * whose text is now more than one passage becomes one row per passage, in the same place (topic, metadata, chunk
     * index). A row deleted meanwhile (its topic was deleted) is left deleted.
     */
    public async replaceVectors(embeddingModel: string, rows: ReembeddedRow[]): Promise<void> {
        if (!usesDesktopDatabase() || rows.length === 0) return;
        const table = desktopEmbeddingsTable;
        await db.transaction(async tx => {
            for (const { embeddingId, passages } of rows) {
                const [stored] = await tx.select().from(table).where(eq(table.embeddingId, embeddingId));
                if (!stored) continue;
                const [first, ...rest] = passages.map(({ text, embedding }) => ({
                    embedding,
                    embeddingModel,
                    embeddedText: text,
                    originContent: text === stored.embeddedText ? stored.originContent : contentOf(stored.originContent, text),
                }));
                await tx
                    .update(table)
                    .set({ ...first, updatedAt: new Date() })
                    .where(eq(table.embeddingId, embeddingId));
                const { topicId, contentType, metadata, chunkIndex, createdAt } = stored;
                if (rest.length > 0) {
                    await tx.insert(table).values(rest.map(passage => ({ ...passage, topicId, contentType, metadata, chunkIndex, createdAt })));
                }
            }
        });
    }

    /** The table definition that matches the database in use. */
    private table(): typeof websiteEmbeddingsTable {
        // The desktop table has every Website column, so it can be used wherever the Website table is.
        return usesDesktopDatabase() ? (desktopEmbeddingsTable as unknown as typeof websiteEmbeddingsTable) : websiteEmbeddingsTable;
    }

    private async search(
        queryEmbedding: number[],
        topK: number,
        embeddingModel: string,
        topicId: number,
        withText: boolean
    ): Promise<SimilarEmbedding[]> {
        const table = this.table();
        const distance = sql<number>`(${table.embedding} <=> ${vectorLiteral(queryEmbedding)}::vector)`;
        const conditions: SQL[] = [eq(table.topicId, topicId)];
        if (usesDesktopDatabase()) conditions.push(eq(desktopEmbeddingsTable.embeddingModel, embeddingModel));

        // rows that say no place stand for themselves
        const place = sql`coalesce(nullif(${table.metadata}, '{}'::jsonb), to_jsonb(${table.embeddingId}))`;
        const passages = db
            .select({
                embeddingId: table.embeddingId,
                topicId: table.topicId,
                originContent: table.originContent,
                contentType: table.contentType,
                metadata: table.metadata,
                chunkIndex: table.chunkIndex,
                createdAt: table.createdAt,
                ...(withText && usesDesktopDatabase() ? { embeddedText: desktopEmbeddingsTable.embeddedText } : {}),
                distance: distance.as('distance'),
                rank: sql<number>`row_number() over (partition by ${table.contentType}, ${place} order by ${distance}, ${table.embeddingId})`.as('rank'),
            })
            .from(table)
            .where(and(...conditions))
            .as('passages');

        const rows = await db
            .select()
            .from(passages)
            .where(eq(passages.rank, 1))
            // ties broken by id, so the same query always returns the same rows
            .orderBy(passages.distance, asc(passages.embeddingId))
            .limit(topK);

        return rows.map(({ distance: d, rank: _rank, ...row }) => ({ ...row, similarity: 1 - Number(d) }));
    }
}

export const embeddingRepo = new EmbeddingRepo();
