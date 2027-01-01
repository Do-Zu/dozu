/**
 * #200: tracking rows belong to one item of one type. Flashcard and question ids both start at 1, so the topic list's
 * counts must not pick up a question's row, and deleting a card or question must delete its row. Over real HTTP on the
 * Desktop App's database.
 */
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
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
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-tracking-'));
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
    apiUrl = `http://127.0.0.1:${(api.address() as AddressInfo).port}/api`;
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

const send = async (method: string, route: string, payload?: unknown) => {
    const response = await fetch(`${apiUrl}${route}`, {
        method,
        // The web client sends its clock and timezone with every request.
        headers: { 'content-type': 'application/json', 'x-timestamp': new Date().toISOString(), 'x-timezone': 'UTC' },
        body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    const body = (await response.json()) as { data: any };
    return { status: response.status, data: body.data };
};

const createTopic = async (): Promise<number> => {
    const [row] = await query<{ topic_id: number }>(
        sql`insert into topics (user_id, name) values (1, 'Spanish') returning topic_id`
    );
    return row.topic_id;
};

type ItemType = 'flashcard' | 'question';

const track = (topicId: number, itemId: number, type: ItemType, status = 'new', userId = 1) =>
    query(sql`
        insert into item_spaced_repetition_tracking (item_id, user_id, topic_id, type, status, next_review)
        values (${itemId}, ${userId}, ${topicId}, ${type}, ${status}, now() - interval '1 day')`);

/** Explicit ids, so that a card and a question of the same lesson share one, as the two sequences do in real data. */
const addCard = async (topicId: number, id: number, status = 'new') => {
    await query(sql`insert into flashcards (flashcard_id, topic_id, front, back) values (${id}, ${topicId}, 'f', 'b')`);
    await track(topicId, id, 'flashcard', status);
    return id;
};

const addQuestion = async (topicId: number, id: number, status = 'new') => {
    await query(sql`
        insert into questions (question_id, topic_id, question_text, choices, correct_index, question_type)
        values (${id}, ${topicId}, 'q?', '{"a","b"}', 0, 'multiple-choice')`);
    await track(topicId, id, 'question', status);
    return id;
};

/** The tracking rows of a lesson, as `type:itemId`. */
const trackedIn = async (topicId: number): Promise<string[]> => {
    const rows = await query<{ item: string }>(sql`
        select type::text || ':' || item_id as item from item_spaced_repetition_tracking
        where topic_id = ${topicId} order by type, item_id`);
    return rows.map(row => row.item);
};

describe('the topic list', () => {
    it("counts a lesson's flashcards, not its questions or another user's rows with the same ids", async () => {
        const topicId = await createTopic();
        for (const id of [101, 102, 103]) await addCard(topicId, id);
        for (const id of [101, 102, 103]) await addQuestion(topicId, id, 'learning');
        await query(
            sql`insert into users (user_id, email, username, password_hash) values (2, 'two@local', 'two', 'x')`
        );
        await track(topicId, 101, 'flashcard', 'learning', 2);

        const { data } = await send('GET', '/topics');
        const listed = data.find((topic: { topicId: number }) => topic.topicId === topicId);

        expect(listed.flashcardCounts).toEqual({ total: 3, new: 3, learning: 0, review: 0 });
        // The same numbers the lesson itself shows.
        const lesson = await send('GET', `/topics/${topicId}`);
        expect(lesson.data.flashcardCounts).toEqual(listed.flashcardCounts);
    });
});

describe('deleting', () => {
    it("removes the schedule of the flashcards deleted from the lesson's card list, and of nothing else", async () => {
        const topicId = await createTopic();
        const otherTopicId = await createTopic();
        await addCard(topicId, 201);
        await addCard(topicId, 202);
        await addQuestion(topicId, 201);
        await addCard(otherTopicId, 203);

        // 203 is another lesson's card, so this lesson's delete touches neither it nor its schedule.
        const response = await send('DELETE', `/topics/${topicId}/flashcards/v2`, { flashcards: [201, 203] });

        expect(response).toEqual({ status: 200, data: [201] });
        expect(await trackedIn(topicId)).toEqual(['flashcard:202', 'question:201']);
        expect(await trackedIn(otherTopicId)).toEqual(['flashcard:203']);
    });

    it('removes the schedule of the flashcards deleted from the flashcard editor', async () => {
        const topicId = await createTopic();
        await addCard(topicId, 301);
        await addCard(topicId, 302);
        await addQuestion(topicId, 301);

        const response = await send('POST', `/topics/${topicId}/flashcards/batch/changes`, {
            flashcardsDeleted: [301],
        });

        expect(response.status).toBe(201);
        expect(await trackedIn(topicId)).toEqual(['flashcard:302', 'question:301']);
    });

    it('removes the schedule of deleted questions, and keeps the flashcards with the same ids', async () => {
        const topicId = await createTopic();
        await addCard(topicId, 401);
        await addQuestion(topicId, 401);
        await addQuestion(topicId, 402);

        const response = await send('POST', `/questions/batch?topicId=${topicId}`, { delete: [401] });

        expect(response.status).toBe(201);
        expect(await trackedIn(topicId)).toEqual(['flashcard:401', 'question:402']);
    });
});
