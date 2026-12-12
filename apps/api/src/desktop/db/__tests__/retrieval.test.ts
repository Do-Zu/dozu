import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';
import { LocalEmbedder } from '@/embedding/localEmbedder';
import { describeWithModel } from '@/embedding/__tests__/withModel';
import { SAMPLES, type Position, type Question, type Sample } from './retrievalSample';

/**
 * #84: does a question find the page, or the place in a video, that answers it? Run on the en/vi sample with the real
 * model, comparing what was stored before (one vector per page or transcript sentence, cut at 128 tokens) with what
 * the strategies store and search now (passages, one result per page or time).
 */
jest.setTimeout(300_000);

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

/** Lines of about ten words, as a PDF wraps them and as captions are cut. */
const lines = (text: string): string[] => text.match(/(?:\S+\s+){0,9}\S+/g)!;

/** Seconds between the start of one section of the transcript and the next. */
const SECTION_SECONDS = 600;

/** Each page as a section of captions, four seconds apart, with a long pause before the next section. */
const captionsOf = (sample: Sample) =>
    sample.pages.flatMap((sentences, page) =>
        lines(sentences.join(' ')).map((text, i) => ({ text, startSecond: page * SECTION_SECONDS + i * 4 }))
    );

/** `wordCount` large enough that a section is one merged sentence, as the longest sentences of a real video are. */
const youtubeMetadata = (segments: ReturnType<typeof captionsOf>) => ({
    videoInfo: { videoId: 'aaaaaaaaaaa', duration: '2400' },
    wordCount: 100_000,
    lengthContent: 500_000,
    segments,
});

interface Outcome {
    position: Position;
    /** 1-based rank of the right page among the results, 0 when it is not among the top 3. */
    rank: number;
}

const summary = (outcomes: Outcome[]) => {
    const hits = (at: Outcome[]) => `${at.filter(o => o.rank === 1).length}/${at.length}`;
    return {
        'top 1': hits(outcomes),
        'top 3': `${outcomes.filter(o => o.rank > 0).length}/${outcomes.length}`,
        MRR: (outcomes.reduce((sum, o) => sum + (o.rank ? 1 / o.rank : 0), 0) / outcomes.length).toFixed(2),
        'top 1, start of page': hits(outcomes.filter(o => o.position === 'start')),
        'top 1, middle': hits(outcomes.filter(o => o.position === 'middle')),
        'top 1, end': hits(outcomes.filter(o => o.position === 'end')),
    };
};

const top1 = (outcomes: Outcome[]) => outcomes.filter(o => o.rank === 1).length;

/**
 * Floors under what was measured when passages came in (#84), per language: top 1 went from 5 of 12 to 9 (en) and 8
 * (vi), and the right page went from 9 or 10 in the top 3 to all 12. Nothing near the end of a page was found before.
 */
const expectBetter = (old: Outcome[], now: Outcome[]) => {
    expect(top1(now)).toBeGreaterThanOrEqual(top1(old) + 3);
    expect(now.filter(o => o.rank > 0).length).toBeGreaterThanOrEqual(11);
};

describeWithModel('retrieval on the en/vi sample (#84)', () => {
    let embedder: LocalEmbedder;
    let dataDir: string;
    const report: Record<string, ReturnType<typeof summary>> = {};

    beforeAll(async () => {
        embedder = new LocalEmbedder();
        dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-retrieval-'));
        const { startDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
        await startDesktopDatabase(
            { DOZU_DESKTOP: '1', DOZU_DATA_DIR: dataDir },
            { createJobQueue: () => new InMemoryJobQueue(), embedder }
        );
    });
    afterAll(async () => {
        process.stdout.write(
            `\n#84 retrieval, before -> after\n${Object.entries(report)
                .map(([name, r]) => `${name}: ${JSON.stringify(r)}`)
                .join('\n')}\n`
        );
        const { stopDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
        await stopDesktopDatabase();
        await embedder.close();
        fs.rmSync(dataDir, { recursive: true, force: true });
    });

    const createTopic = async (name: string): Promise<number> => {
        const { default: db } = await import('@/libs/drizzleClient.lib');
        const result = await db.execute(sql`insert into topics (user_id, name) values (1, ${name}) returning topic_id`);
        return (result.rows[0] as { topic_id: number }).topic_id;
    };

    /** As before #84: each text one vector, the model reading its first 128 tokens; the best three texts. */
    const before = async (texts: Array<{ page: number; text: string }>, questions: Question[]): Promise<Outcome[]> => {
        const vectors = await embedder.embed(texts.map(t => t.text));
        const outcomes: Outcome[] = [];
        for (const { query, page, position } of questions) {
            const q = await embedder.embedOne(query);
            const ranked = vectors
                .map((v, i) => ({ page: texts[i].page, score: v.reduce((sum, x, d) => sum + x * q[d], 0) }))
                .sort((a, b) => b.score - a.score)
                .slice(0, 3);
            outcomes.push({ position, rank: ranked.findIndex(r => r.page === page) + 1 });
        }
        return outcomes;
    };

    const outcomesOf = async (
        questions: Question[],
        search: (query: string) => Promise<number[]>
    ): Promise<Outcome[]> => {
        const outcomes: Outcome[] = [];
        for (const { query, page, position } of questions)
            outcomes.push({ position, rank: (await search(query)).indexOf(page) + 1 });
        return outcomes;
    };

    it.each(SAMPLES)('finds more of the right PDF pages ($language)', async sample => {
        const { PdfFileEmbeddingService, pdfPagesToEmbed } = await import(
            '@/services/embedding/v1/strategies/PdfFileEmbeddingStrategy'
        );
        const pages = sample.pages.map(sentences => lines(sentences.join(' ')).join('\n'));
        const old = await before(
            pdfPagesToEmbed(pages).map(p => ({ page: p.pageNumber, text: p.text })),
            sample.questions
        );

        const pdf = new PdfFileEmbeddingService(embedder);
        const topicId = await createTopic(`pdf ${sample.language}`);
        mockPdfPages.splice(0, mockPdfPages.length, ...pages);
        await pdf.process({ type: 'file', topicId, metadata: { fileKey: 'k' } });
        const now = await outcomesOf(sample.questions, async query => {
            const found = await pdf.queryTopSimilarity({ type: 'file', topicId, query, topK: 3 });
            const foundPages = found.map(f => (f.metadata as { pageNumber: number }).pageNumber);
            expect(new Set(foundPages).size).toBe(foundPages.length);
            return foundPages;
        });

        report[`PDF ${sample.language} before`] = summary(old);
        report[`PDF ${sample.language} after`] = summary(now);
        expectBetter(old, now);
    });

    it.each(SAMPLES)('finds more of the right places in a transcript ($language)', async sample => {
        const { YoutubeEmbeddingService } = await import('@/services/embedding/v1/strategies/YoutubeEmbeddingStrategy');
        const { transcriptSentences } = await import('@/services/embedding/v1/transcriptSentences');
        const { calculateAttributeEmbedding } = await import('@/utils/youtube/youtube.util');
        const segments = captionsOf(sample);
        const metadata = youtubeMetadata(segments);
        const { maxGap, minLength } = calculateAttributeEmbedding({ ...metadata, duration: 2400 });
        const sectionOf = (seconds: number) => Math.floor(seconds / SECTION_SECONDS) + 1;
        const sentences = transcriptSentences(segments, maxGap, minLength);
        const old = await before(
            sentences.map(s => ({ page: sectionOf(s.start), text: s.text })),
            sample.questions
        );

        const topicId = await createTopic(`youtube ${sample.language}`);
        const youtube = new YoutubeEmbeddingService(embedder);
        await youtube.process({ type: 'youtube', topicId, metadata });
        const now = await outcomesOf(sample.questions, async query => {
            // several passages of a section have their own times: the sections of the best results, in order
            const found = await youtube.queryTopSimilarity({ type: 'youtube', topicId, query, topK: 100 });
            const times = found.map(f => (f.metadata as { startTime: number }).startTime);
            expect(new Set(times).size).toBe(times.length);
            return [...new Set(times.map(sectionOf))].slice(0, 3);
        });

        report[`transcript ${sample.language} before`] = summary(old);
        report[`transcript ${sample.language} after`] = summary(now);
        expectBetter(old, now);
    });
});
