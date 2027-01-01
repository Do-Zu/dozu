/**
 * "New cards per day" and "Maximum reviews per day" (issue #193) over real HTTP on the Desktop App's database.
 */
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { addDays, subDays } from 'date-fns';
import { sql } from 'drizzle-orm';
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';

jest.setTimeout(120_000);

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

let dataDir: string;
let api: http.Server;
let apiUrl: string;

beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-limits-'));
    const { startDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await startDesktopDatabase(
        { DOZU_DESKTOP: '1', DOZU_DATA_DIR: dataDir },
        { createJobQueue: () => new InMemoryJobQueue() }
    );

    const { default: router } = await import('@/routes/api.routes');
    const { handleError } = await import('@/core/error');
    const { default: successHandler } = await import('@/core/success');
    const app = express();
    app.use(express.json());
    app.use(successHandler);
    app.use('/api', router);
    app.use(handleError);
    api = http.createServer(app);
    await new Promise<void>(resolve => api.listen(0, '127.0.0.1', resolve));
    apiUrl = `http://127.0.0.1:${(api.address() as AddressInfo).port}/api/topics`;
});

afterAll(async () => {
    api.closeAllConnections();
    await new Promise(resolve => api.close(resolve));
    const { stopDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await stopDesktopDatabase();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

const query = async <T = Record<string, unknown>>(statement: ReturnType<typeof sql>): Promise<T[]> => {
    const { db } = await import('@/libs/drizzleClient.lib');
    return (await db().execute(statement)).rows as T[];
};

/** A lesson with its own settings, so each test chooses its limits. */
const createLesson = async (newPerDay: number, reviewsPerDay: number): Promise<number> => {
    const [{ topic_id }] = await query<{ topic_id: number }>(
        sql`insert into topics (user_id, name) values (1, 'Spanish') returning topic_id`
    );
    const [{ anki_setting_id }] = await query<{ anki_setting_id: number }>(sql`
        insert into anki_settings (user_id, name, new_cards_per_day, maximum_reviews_per_day)
        values (1, ${`limits ${topic_id}`}, ${newPerDay}, ${reviewsPerDay}) returning anki_setting_id`);
    await query(
        sql`insert into user_topic_settings (user_id, topic_id, setting_id) values (1, ${topic_id}, ${anki_setting_id})`
    );
    return topic_id;
};

const addCard = async (
    topicId: number,
    { status = 'new', nextReview = subDays(new Date(), 1) }: { status?: string; nextReview?: Date } = {}
): Promise<number> => {
    const [{ flashcard_id }] = await query<{ flashcard_id: number }>(
        sql`insert into flashcards (topic_id, front, back) values (${topicId}, 'hola', 'hello') returning flashcard_id`
    );
    await query(sql`
        insert into item_spaced_repetition_tracking (item_id, user_id, topic_id, type, status, step, review_interval, next_review)
        values (${flashcard_id}, 1, ${topicId}, 'flashcard', ${status}, ${status === 'review' ? null : 0},
                ${status === 'review' ? 1 : 0}, ${nextReview.toISOString()})`);
    return flashcard_id;
};

const addCards = async (topicId: number, count: number, card: Parameters<typeof addCard>[1] = {}) => {
    const ids: number[] = [];
    for (let i = 0; i < count; i++) ids.push(await addCard(topicId, card));
    return ids;
};

interface Clock {
    at?: Date;
    timezone?: string;
}

const headers = ({ at = new Date(), timezone = 'UTC' }: Clock) => ({
    'content-type': 'application/json',
    'x-timestamp': at.toISOString(),
    'x-timezone': timezone,
});

const due = async (topicId: number, clock: Clock = {}) => {
    const response = await fetch(`${apiUrl}/${topicId}/flashcards/v2/learning`, { headers: headers(clock) });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: { flashcardId: number; status: string }[] };
    return body.data;
};

const dueIds = async (topicId: number, clock: Clock = {}) => (await due(topicId, clock)).map(card => card.flashcardId);

const rate = async (topicId: number, flashcardId: number, rating: number) => {
    const response = await fetch(`${apiUrl}/${topicId}/flashcards/${flashcardId}/review`, {
        method: 'PATCH',
        headers: headers({}),
        body: JSON.stringify({ rating }),
    });
    expect(response.status).toBe(200);
};

const AGAIN = 1;
const GOOD = 3;
const EASY = 4;

describe('new cards per day', () => {
    it('serves no more new cards than the limit', async () => {
        const topicId = await createLesson(5, 200);
        const cards = await addCards(topicId, 60);

        expect(await dueIds(topicId)).toEqual(cards.slice(0, 5));
    });

    it('counts the new cards already learned today, and starts again the next day', async () => {
        const topicId = await createLesson(5, 200);
        const cards = await addCards(topicId, 12);

        await rate(topicId, cards[0], EASY);
        await rate(topicId, cards[1], EASY);

        expect(await dueIds(topicId)).toEqual(cards.slice(2, 5));
        expect(await dueIds(topicId, { at: addDays(new Date(), 1) })).toEqual(cards.slice(2, 7));
    });

    it('keeps a card that is being learned, over the limit or not', async () => {
        const topicId = await createLesson(1, 200);
        const cards = await addCards(topicId, 3);

        await rate(topicId, cards[0], AGAIN); // back in a minute, inside the learn-ahead window

        expect(await due(topicId)).toEqual([expect.objectContaining({ flashcardId: cards[0], status: 'learning' })]);
    });

    it('serves none when the limit is 0', async () => {
        const topicId = await createLesson(0, 200);
        await addCards(topicId, 3);

        expect(await dueIds(topicId)).toEqual([]);
    });
});

describe('maximum reviews per day', () => {
    it('serves the most overdue review cards up to the limit', async () => {
        const topicId = await createLesson(0, 10);
        const newer = await addCards(topicId, 10, { status: 'review', nextReview: subDays(new Date(), 1) });
        const older = await addCards(topicId, 10, { status: 'review', nextReview: subDays(new Date(), 5) });

        expect(await dueIds(topicId)).toEqual(older);
        expect(newer).toHaveLength(10);
    });

    it('counts the reviews already done today', async () => {
        const topicId = await createLesson(0, 3);
        const cards = await addCards(topicId, 8, { status: 'review' });

        await rate(topicId, cards[0], GOOD);
        await rate(topicId, cards[1], GOOD);

        expect(await dueIds(topicId)).toEqual([cards[2]]);
        expect(await dueIds(topicId, { at: addDays(new Date(), 1) })).toEqual(cards.slice(2, 5));
    });

    it('does not limit cards that are being learned or relearned', async () => {
        const topicId = await createLesson(0, 0);
        const learning = await addCard(topicId, { status: 'learning' });
        const relearning = await addCard(topicId, { status: 'relearning' });
        await addCard(topicId, { status: 'review' });

        expect(await dueIds(topicId)).toEqual([learning, relearning]);
    });
});

describe('a day is the local day of the learner', () => {
    it('counts a card learned after local midnight as learned today', async () => {
        const topicId = await createLesson(2, 200);
        const cards = await addCards(topicId, 4, { nextReview: new Date('2026-03-01T00:00:00Z') });
        // 2026-03-09 18:00 UTC is already 2026-03-10 01:00 in Ho Chi Minh City.
        await query(sql`
            update item_spaced_repetition_tracking
            set status = 'review', introduced_at = '2026-03-09T18:00:00Z', last_reviewed = '2026-03-09T18:00:00Z',
                next_review = '2026-03-13T00:00:00Z'
            where item_id = ${cards[0]} and type = 'flashcard'`);
        const at = new Date('2026-03-10T03:00:00Z');

        expect(await dueIds(topicId, { at, timezone: 'Asia/Ho_Chi_Minh' })).toEqual([cards[1]]);
        expect(await dueIds(topicId, { at, timezone: 'UTC' })).toEqual([cards[1], cards[2]]);
    });
});

describe('the lesson endpoint', () => {
    it('says how many review cards are left for today', async () => {
        const topicId = await createLesson(20, 3);
        const [card] = await addCards(topicId, 5, { status: 'review' });
        await rate(topicId, card, GOOD);

        const response = await fetch(`${apiUrl}/${topicId}`, { headers: headers({}) });
        const body = (await response.json()) as { data: { reviewCardsLeftToday: number } };

        expect(body.data.reviewCardsLeftToday).toBe(2);
    });
});
