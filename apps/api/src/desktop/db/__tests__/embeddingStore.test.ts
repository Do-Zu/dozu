import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { sql } from 'drizzle-orm';
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';
import { LocalEmbedder, type TextEmbedder } from '@/embedding/localEmbedder';
import { EMBEDDING_MODEL_KEY } from '@/embedding/model';
import type { TextChunk } from '@/embedding/chunking';
import { describeWithModel } from '@/embedding/__tests__/withModel';
import type { NewEmbedding } from '@/repositories/embedding/embedding.repo';

/**
 * #83: vectors in pgvector in the desktop database (ADR 0006, ADR 0008), run on the real migrated PGlite database:
 * stored with the model that made them, searched exactly within one topic, inserted in batches, re-embedded in the
 * background when the model changes.
 */
jest.setTimeout(120_000);

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

const mockPdfPages: string[] = [];
jest.mock('@/services/uploads/files/localFileStore.service', () => ({
    localFileStore: { read: jest.fn(async () => ({ content: Buffer.from('%PDF') })) },
}));
jest.mock('@/services/pdf/pdfText.service', () => ({
    extractPdfText: jest.fn(async () => ({ pages: mockPdfPages })),
}));

const DIMENSIONS = 384;

const unit = (values: number[]): number[] => {
    const norm = Math.sqrt(values.reduce((sum, v) => sum + v * v, 0));
    return values.map(v => v / norm);
};

/** A deterministic unit vector per text, so a test knows which vector each text gets. */
const fakeVector = (text: string, salt = ''): number[] => {
    const values: number[] = [];
    for (let block = 0; values.length < DIMENSIONS; block++) {
        const bytes = crypto.createHash('sha256').update(`${salt}|${block}|${text}`).digest();
        for (const byte of bytes) values.push(byte / 255 - 0.5);
    }
    return unit(values.slice(0, DIMENSIONS));
};

class FakeEmbedder implements TextEmbedder {
    readonly calls: string[][] = [];
    constructor(readonly modelKey: string) {}
    /** One passage per text, except that ' | ' marks where this fake cuts a text too long to embed whole. */
    async chunk(texts: string[]): Promise<TextChunk[][]> {
        return texts.map(text => text.split(' | ').map(part => ({ text: part, start: text.indexOf(part) })));
    }
    async embed(texts: string[]): Promise<number[][]> {
        this.calls.push(texts);
        return texts.map(t => fakeVector(t, this.modelKey));
    }
    async embedOne(text: string): Promise<number[]> {
        return (await this.embed([text]))[0];
    }
}

/** Seeded random unit vectors, near `center` when given. */
const randomVectors = (count: number, seed: number, center?: number[], spread = 1): number[][] => {
    let state = seed;
    const next = () => {
        state = (state * 1103515245 + 12345) % 2147483648;
        return state / 2147483648 - 0.5;
    };
    return Array.from({ length: count }, () => unit(Array.from({ length: DIMENSIONS }, (_, i) => (center ? center[i] : 0) + next() * spread)));
};

const cosine = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0);

let dataDir: string;

/** Starts the Local Service's database. The background re-embedding it starts is returned, not awaited. */
const start = async (embedder: TextEmbedder = new FakeEmbedder('fake@1')) => {
    const { startDesktopDatabase, backgroundReembedding } = await import('@/desktop/db/startDesktopDatabase');
    await startDesktopDatabase(
        { DOZU_DESKTOP: '1', DOZU_DATA_DIR: dataDir },
        { createJobQueue: () => new InMemoryJobQueue(), embedder }
    );
    return backgroundReembedding()!.done;
};
const stop = async () => (await import('@/desktop/db/startDesktopDatabase')).stopDesktopDatabase();
const database = async () => (await import('@/libs/drizzleClient.lib')).db();
const repo = async () => (await import('@/repositories/embedding/embedding.repo')).embeddingRepo;

const rowsOf = async <T,>(query: ReturnType<typeof sql>): Promise<T[]> => (await (await database()).execute(query)).rows as T[];

const createTopic = async (name: string): Promise<number> =>
    (await rowsOf<{ topic_id: number }>(sql`insert into topics (user_id, name) values (1, ${name}) returning topic_id`))[0].topic_id;

const row = (topicId: number, embedding: number[], embeddingModel: string, text = 'text', chunkIndex = 0): NewEmbedding => ({
    topicId,
    embedding,
    embeddingModel,
    embeddedText: text,
    originContent: { type: 'text', content: text },
    contentType: 'youtube',
    metadata: {},
    chunkIndex,
});

beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-vectors-'));
    mockPdfPages.length = 0;
    await (await start()); // nothing stored yet: let its re-embedding check finish before a test seeds rows
});

afterEach(async () => {
    await stop();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('storing vectors', () => {
    it('stores each vector with the model that made it and the text it embedded', async () => {
        const { PdfFileEmbeddingService } = await import('@/services/embedding/v1/strategies/PdfFileEmbeddingStrategy');
        const embedder = new FakeEmbedder('fake@1');
        const pdf = new PdfFileEmbeddingService(embedder);
        const topicId = await createTopic('Biology');
        mockPdfPages.push('Tế bào là đơn vị\n\n\ncơ bản', '', 'Mitochondria   make ATP');

        const result = await pdf.process({ type: 'file', topicId, metadata: { fileKey: 'k' } });

        expect(result).toMatchObject({ pageCount: 2, countEmbed: 2 });
        const stored = await rowsOf<{ embedding_model: string; embedded_text: string; page: number; embedding: string }>(
            sql`select embedding_model, embedded_text, (metadata->>'pageNumber')::int as page, embedding::text
                from embeddings where topic_id = ${topicId} order by chunk_index`
        );
        expect(stored.map(({ embedding_model, embedded_text, page }) => ({ embedding_model, embedded_text, page }))).toEqual([
            { embedding_model: 'fake@1', embedded_text: 'Tế bào là đơn vị\ncơ bản', page: 1 },
            { embedding_model: 'fake@1', embedded_text: 'Mitochondria make ATP', page: 3 },
        ]);
        const vector = JSON.parse(stored[1].embedding) as number[];
        expect(cosine(vector, fakeVector('Mitochondria make ATP', 'fake@1'))).toBeGreaterThan(0.99999);

        // and the strategy searches what it stored
        const [best] = await pdf.queryTopSimilarity({ type: 'file', topicId, query: 'Mitochondria make ATP', topK: 1 });
        expect(best).toMatchObject({ topicId, metadata: { pageNumber: 3 } });
        expect(best.similarity).toBeCloseTo(1, 5);
    });

    it(`inserts in statements of INSERT_BATCH_SIZE rows, all or nothing`, async () => {
        const { INSERT_BATCH_SIZE } = await import('@/repositories/embedding/embedding.repo');
        const topicId = await createTopic('Many');
        const db = await database();
        // counts INSERT statements (not rows) on embeddings
        for (const statement of [
            'create table insert_statements (n int not null)',
            'insert into insert_statements values (0)',
            `create function count_insert_statement() returns trigger language plpgsql as
                $$ begin update insert_statements set n = n + 1; return null; end $$`,
            'create trigger count_inserts after insert on embeddings for each statement execute function count_insert_statement()',
        ])
            await db.execute(sql.raw(statement));
        const total = INSERT_BATCH_SIZE * 2 + 50;
        const vectors = randomVectors(total, 7);

        const stored = await (await repo()).insertEmbeddingsBatch(vectors.map((v, i) => row(topicId, v, 'fake@1', `t${i}`, i)));

        expect(stored).toHaveLength(total);
        expect(new Set(stored.map(r => r.embeddingId)).size).toBe(total);
        expect((await rowsOf<{ n: number }>(sql`select n from insert_statements`))[0].n).toBe(3);

        // a bad row in the last statement stores none of them
        const broken = vectors.map((v, i) => row(topicId, i === total - 1 ? v.slice(1) : v, 'fake@1', `again${i}`, i));
        await expect((await repo()).insertEmbeddingsBatch(broken)).rejects.toThrow();
        expect((await rowsOf<{ n: number }>(sql`select count(*)::int as n from embeddings where embedded_text like 'again%'`))[0].n).toBe(0);
    });
});

describe('searching one topic', () => {
    it('returns the exact top k of that topic, even when other topics hold closer vectors', async () => {
        const query = randomVectors(1, 1)[0];
        const small = await createTopic('Small');
        const big = await createTopic('Big');
        const smallVectors = randomVectors(40, 2);
        // the other topic is larger and much closer to the query, so the closest vectors overall are none of these
        const bigVectors = randomVectors(2000, 3, query, 0.05);
        const r = await repo();
        await r.insertEmbeddingsBatch(smallVectors.map((v, i) => row(small, v, 'fake@1', `s${i}`, i)));
        await r.insertEmbeddingsBatch(bigVectors.map((v, i) => row(big, v, 'fake@1', `b${i}`, i)));

        const found = await r.findSimilarEmbeddings({ queryEmbedding: query, topicId: small, embeddingModel: 'fake@1', topK: 10 });

        const expected = smallVectors
            .map((v, i) => ({ chunkIndex: i, similarity: cosine(v, query) }))
            .sort((a, b) => b.similarity - a.similarity)
            .slice(0, 10);
        expect(found.map(f => f.chunkIndex)).toEqual(expected.map(e => e.chunkIndex));
        expect(found.every(f => f.topicId === small)).toBe(true);
        found.forEach((f, i) => expect(f.similarity).toBeCloseTo(expected[i].similarity, 5));
    });

    it('has no approximate vector index, so the plan reads the topic and sorts it', async () => {
        const indexes = await rowsOf<{ indexname: string; indexdef: string }>(
            sql`select indexname, indexdef from pg_indexes where tablename = 'embeddings' order by indexname`
        );
        expect(indexes.map(i => i.indexname)).toEqual(['embeddings_pkey', 'embeddings_topic_id_idx']);
        expect(indexes.some(i => /hnsw|ivfflat/i.test(i.indexdef))).toBe(false);
    });

    it('returns each page or time once, with its closest passage, so one page cannot fill the results', async () => {
        const topicId = await createTopic('Pages');
        const query = randomVectors(1, 6)[0];
        // page 1 has many passages close to the query; pages 2 and 3 have one each, further away
        const spreads = [0.3, 0.1, 0.2, 0.25, 0.35, 0.4];
        const near = spreads.map((spread, i) => randomVectors(1, 10 + i, query, spread)[0]);
        const far = [randomVectors(1, 20, query, 0.8)[0], randomVectors(1, 21, query, 1.2)[0]];
        const at = (vector: number[], pageNumber: number, text: string) => ({ ...row(topicId, vector, 'fake@1', text), metadata: { pageNumber } });
        const r = await repo();
        await r.insertEmbeddingsBatch([...near.map((v, i) => at(v, 1, `p1.${i}`)), at(far[0], 2, 'p2'), at(far[1], 3, 'p3')]);

        const found = await r.findSimilarEmbeddings({ queryEmbedding: query, topicId, embeddingModel: 'fake@1', topK: 3 });

        expect(found.map(f => f.metadata)).toEqual([{ pageNumber: 1 }, { pageNumber: 2 }, { pageNumber: 3 }]);
        expect(found[0].originContent.content).toBe('p1.1'); // the closest of page 1's passages
        expect(found[0].similarity).toBeCloseTo(cosine(near[1], query), 5);
        expect(found[0].createdAt).toBeInstanceOf(Date);
    });

    it('compares only vectors of the current model', async () => {
        const topicId = await createTopic('Mixed');
        const query = randomVectors(1, 4)[0];
        const r = await repo();
        await r.insertEmbeddingsBatch([row(topicId, query, 'old@0', 'same as the query'), row(topicId, randomVectors(1, 5)[0], 'fake@1', 'current')]);

        const found = await r.findSimilarEmbeddings({ queryEmbedding: query, topicId, embeddingModel: 'fake@1', topK: 5 });

        expect(found).toHaveLength(1);
        expect(found[0].originContent).toEqual({ type: 'text', content: 'current' });
    });
});

describe('re-embedding when the model changes', () => {
    const seedOldRows = async (count: number) => {
        const topicId = await createTopic('Old');
        await (await repo()).insertEmbeddingsBatch(
            Array.from({ length: count }, (_, i) => row(topicId, fakeVector(`text ${i}`, 'old@0'), 'old@0', `text ${i}`, i))
        );
        return topicId;
    };

    it('embeds every older vector again from its stored text, a batch at a time', async () => {
        const { reembedStaleVectors } = await import('@/services/embedding/reembedding');
        const topicId = await seedOldRows(10);
        const embedder = new FakeEmbedder('new@2');

        const result = await reembedStaleVectors({ embedder, batchSize: 4 });

        expect(result).toEqual({ stale: 10, reembedded: 10, stopped: false });
        expect(embedder.calls.map(c => c.length)).toEqual([4, 4, 2]);
        const rows = await rowsOf<{ embedding_model: string; embedded_text: string; embedding: string }>(
            sql`select embedding_model, embedded_text, embedding::text from embeddings where topic_id = ${topicId}`
        );
        expect(rows.every(r => r.embedding_model === 'new@2')).toBe(true);
        for (const r of rows) expect(cosine(JSON.parse(r.embedding), fakeVector(r.embedded_text, 'new@2'))).toBeGreaterThan(0.99999);
        expect(await (await repo()).countStale('new@2')).toBe(0);

        const [best] = await (await repo()).findSimilarEmbeddings({
            queryEmbedding: fakeVector('text 3', 'new@2'),
            topicId,
            embeddingModel: 'new@2',
            topK: 1,
        });
        expect(best.originContent).toEqual({ type: 'text', content: 'text 3' });
    });

    it('cuts a row holding more than one passage into one row each, in the same place', async () => {
        const { reembedStaleVectors } = await import('@/services/embedding/reembedding');
        const topicId = await createTopic('Whole pages');
        const page = (text: string, pageNumber: number, chunkIndex: number): NewEmbedding => ({
            ...row(topicId, fakeVector(text, 'old@0'), 'old@0', text, chunkIndex),
            originContent: { type: 'object', content: { charCount: text.length } },
            contentType: 'file',
            metadata: { pageNumber },
        });
        await (await repo()).insertEmbeddingsBatch([
            page('start of page one | middle | end of page one', 1, 0),
            page('short page two', 2, 1),
            { ...row(topicId, fakeVector('x', 'old@0'), 'old@0', 'ten minutes | later', 2), metadata: { startTime: 600 } },
        ]);

        expect(await reembedStaleVectors({ embedder: new FakeEmbedder('new@2'), batchSize: 2 })).toEqual({ stale: 3, reembedded: 3, stopped: false });

        const rows = await rowsOf<{ embedded_text: string; origin_content: object; metadata: object; chunk_index: number; embedding: string; embedding_model: string }>(
            sql`select embedded_text, origin_content, metadata, chunk_index, embedding::text, embedding_model
                from embeddings where topic_id = ${topicId} order by chunk_index, embedding_id`
        );
        const stored = rows.map(r => [r.embedded_text, r.metadata, r.chunk_index, r.origin_content]);
        const length = (text: string) => ({ type: 'object', content: { charCount: text.length } });
        expect(stored).toEqual([
            ['start of page one', { pageNumber: 1 }, 0, length('start of page one')],
            ['middle', { pageNumber: 1 }, 0, length('middle')],
            ['end of page one', { pageNumber: 1 }, 0, length('end of page one')],
            ['short page two', { pageNumber: 2 }, 1, length('short page two')],
            ['ten minutes', { startTime: 600 }, 2, { type: 'text', content: 'ten minutes' }],
            ['later', { startTime: 600 }, 2, { type: 'text', content: 'later' }],
        ]);
        for (const r of rows) {
            expect(r.embedding_model).toBe('new@2');
            expect(cosine(JSON.parse(r.embedding), fakeVector(r.embedded_text, 'new@2'))).toBeGreaterThan(0.99999);
        }
        // nothing is left to redo
        expect(await reembedStaleVectors({ embedder: new FakeEmbedder('new@2') })).toMatchObject({ stale: 0 });
    });

    it('does not load the model when nothing is stale', async () => {
        const { reembedStaleVectors } = await import('@/services/embedding/reembedding');
        const topicId = await createTopic('Current');
        await (await repo()).insertEmbeddingsBatch([row(topicId, fakeVector('a'), 'fake@1')]);
        const embedder = new FakeEmbedder('fake@1');
        const spy = jest.spyOn(embedder, 'embed');

        expect(await reembedStaleVectors({ embedder })).toEqual({ stale: 0, reembedded: 0, stopped: false });
        expect(spy).not.toHaveBeenCalled();
    });

    it('stops between batches and carries on next time', async () => {
        const { reembedStaleVectors } = await import('@/services/embedding/reembedding');
        await seedOldRows(9);
        const controller = new AbortController();
        const embedder = new FakeEmbedder('new@2');
        const embed = embedder.embed.bind(embedder);
        jest.spyOn(embedder, 'embed').mockImplementation(async texts => {
            const vectors = await embed(texts);
            if (embedder.calls.length === 2) controller.abort(); // stopped while the second batch was embedding
            return vectors;
        });

        expect(await reembedStaleVectors({ embedder, batchSize: 3, signal: controller.signal })).toEqual({
            stale: 9,
            reembedded: 3,
            stopped: true,
        });
        expect(await (await repo()).countStale('new@2')).toBe(6);

        expect(await reembedStaleVectors({ embedder: new FakeEmbedder('new@2'), batchSize: 3 })).toMatchObject({ stale: 6, reembedded: 6 });
        expect(await (await repo()).countStale('new@2')).toBe(0);
    });

    it('runs in the background when the Local Service starts with a different model', async () => {
        await seedOldRows(5);
        await stop();

        expect(await (await start(new FakeEmbedder('new@2')))).toEqual({ stale: 5, reembedded: 5, stopped: false });
        expect(await (await repo()).countStale('new@2')).toBe(0);
    });

    it('leaves a failed run for the next launch without failing startup', async () => {
        await seedOldRows(3);
        await stop();

        const failing = new FakeEmbedder('new@2');
        jest.spyOn(failing, 'embed').mockRejectedValue(new Error('model missing'));
        expect(await (await start(failing))).toBeUndefined();
        expect(await (await repo()).countStale('new@2')).toBe(3);
    });
});

describeWithModel('with the real model', () => {
    let embedder: LocalEmbedder;
    beforeAll(() => {
        embedder = new LocalEmbedder();
    });
    afterAll(() => embedder.close());

    it('finds the passage a question is about, in Vietnamese and English', async () => {
        const { PdfFileEmbeddingService } = await import('@/services/embedding/v1/strategies/PdfFileEmbeddingStrategy');
        const pdf = new PdfFileEmbeddingService(embedder);
        const topicId = await createTopic('Sinh học');
        mockPdfPages.push(
            'Ty thể là nơi tế bào tạo ra năng lượng dưới dạng ATP.',
            'Quang hợp diễn ra ở lục lạp, nơi cây dùng ánh sáng để tạo đường.',
            'The French Revolution began in 1789 with the storming of the Bastille.'
        );
        await pdf.process({ type: 'file', topicId, metadata: { fileKey: 'k' } });

        const ask = async (query: string) => (await pdf.queryTopSimilarity({ type: 'file', topicId, query, topK: 1 }))[0].metadata;
        expect(await ask('Tế bào lấy năng lượng từ đâu?')).toEqual({ pageNumber: 1 });
        expect(await ask('How do plants use sunlight?')).toEqual({ pageNumber: 2 });
        expect(await ask('Cách mạng Pháp bắt đầu năm nào?')).toEqual({ pageNumber: 3 });
        const models = await rowsOf<{ embedding_model: string }>(sql`select distinct embedding_model from embeddings`);
        expect(models).toEqual([{ embedding_model: EMBEDDING_MODEL_KEY }]);
    });
});
