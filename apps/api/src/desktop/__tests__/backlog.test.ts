/**
 * The flashcard backlog over real HTTP on the Desktop App's database: routes, validation, controller, service and
 * repository.
 */
import express from 'express';
import { randomUUID } from 'node:crypto';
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
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-backlog-'));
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

/** Each test has its own lesson, so they share one database without seeing each other. */
const createLesson = async (cards: number): Promise<{ topicId: number; flashcardIds: number[] }> => {
    const [topic] = await query<{ topic_id: number }>(
        sql`insert into topics (user_id, name) values (1, 'Spanish') returning topic_id`
    );
    const flashcardIds: number[] = [];
    for (let i = 0; i < cards; i++) {
        const [card] = await query<{ flashcard_id: number }>(sql`
            insert into flashcards (topic_id, front, back) values (${topic.topic_id}, ${`front ${i}`}, 'back')
            returning flashcard_id`);
        flashcardIds.push(card.flashcard_id);
    }
    // Opening the cards for learning, as the client does, is what makes them rateable.
    const learning = await fetch(`${apiUrl}/topics/${topic.topic_id}/flashcards/v2/learning`, {
        headers: { 'x-timestamp': new Date().toISOString() },
    });
    expect(learning.status).toBe(200);
    return { topicId: topic.topic_id, flashcardIds };
};

const call = async (method: string, url: string, body?: unknown) => {
    const response = await fetch(`${apiUrl}${url}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await response.json()) as { data?: unknown };
    return { status: response.status, data: json.data };
};

const add = (topicId: number, flashcardIds: number[]) =>
    call('POST', '/backlog/add', {
        topicId,
        items: flashcardIds.map((flashcardId, orderIndex) => ({ flashcardId, source: 'first_half', orderIndex })),
    });

const reserve = async (topicId: number) => {
    const response = await call('POST', '/backlog/reserve', { topicId, limit: 80, clientRequestId: randomUUID() });
    expect(response.status).toBe(200);
    return (response.data as { items: Array<{ id: number; flashcardId: number }> }).items;
};

const count = (topicId: number) => call('GET', `/backlog/count?topicId=${topicId}`);

const statuses = async (topicId: number) =>
    (
        await query<{ status: string }>(
            sql`select status from flashcard_backlog_items where topic_id = ${topicId} order by id`
        )
    ).map(row => row.status);

/** A failed commit used to leave PGlite out of step, so whatever came next failed too: the card rating was lost. */
const expectNextRequestsToSucceed = async (topicId: number, flashcardId: number) => {
    const rating = await call('PATCH', `/topics/${topicId}/flashcards/${flashcardId}/review`, { rating: 3 });
    expect(rating.status).toBe(200);
    expect((await count(topicId)).status).toBe(200);
};

describe.each([1, 3])('a reserved backlog of %i card(s)', size => {
    it('is consumed by commit, and the requests after it still work', async () => {
        const { topicId, flashcardIds } = await createLesson(size);
        await add(topicId, flashcardIds);
        const items = await reserve(topicId);

        const commit = await call('POST', '/backlog/commit', { topicId, itemIds: items.map(item => item.id) });

        expect(commit).toEqual({ status: 200, data: { updated: size } });
        await expectNextRequestsToSucceed(topicId, flashcardIds[0]);
        expect(await statuses(topicId)).toEqual(Array(size).fill('consumed'));
    });

    it('goes back to the backlog on release, and the requests after it still work', async () => {
        const { topicId, flashcardIds } = await createLesson(size);
        await add(topicId, flashcardIds);
        const items = await reserve(topicId);

        const release = await call('POST', '/backlog/release', { topicId, itemIds: items.map(item => item.id) });

        expect(release).toEqual({ status: 200, data: { updated: size } });
        await expectNextRequestsToSucceed(topicId, flashcardIds[0]);
        expect((await count(topicId)).data).toEqual({ count: size });
    });
});

describe('adding cards to the backlog', () => {
    it('queues a card again once its earlier backlog quiz consumed it', async () => {
        const { topicId, flashcardIds } = await createLesson(2);
        await add(topicId, flashcardIds);
        const items = await reserve(topicId);
        await call('POST', '/backlog/commit', { topicId, itemIds: items.map(item => item.id) });

        const again = await add(topicId, flashcardIds);

        expect(again).toEqual({ status: 201, data: { added: 2, skipped: 0 } });
        expect((await count(topicId)).data).toEqual({ count: 2 });
        expect((await reserve(topicId)).map(item => item.flashcardId)).toEqual(flashcardIds);
    });

    it('skips a card that is still waiting or reserved', async () => {
        const { topicId, flashcardIds } = await createLesson(2);
        await add(topicId, [flashcardIds[0]]);
        await reserve(topicId);
        await add(topicId, [flashcardIds[1]]);

        const again = await add(topicId, flashcardIds);

        expect(again).toEqual({ status: 201, data: { added: 0, skipped: 2 } });
        expect(await statuses(topicId)).toEqual(['reserved', 'active']);
    });

    it('counts a card listed twice in one request once, also when it was consumed', async () => {
        const { topicId, flashcardIds } = await createLesson(1);
        await add(topicId, flashcardIds);
        const items = await reserve(topicId);
        await call('POST', '/backlog/commit', { topicId, itemIds: items.map(item => item.id) });

        const twice = await add(topicId, [flashcardIds[0], flashcardIds[0]]);

        expect(twice).toEqual({ status: 201, data: { added: 1, skipped: 1 } });
    });
});
