/**
 * The calendar's generated week over real HTTP on the Desktop App's database: what is overdue, what a day has no room
 * for, and what changes after a write. Only the clock is faked.
 */
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { sql } from 'drizzle-orm';
import { fromZonedTime } from 'date-fns-tz';
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';

jest.setTimeout(120_000);

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

// The Desktop App's web client and Local Service run on one machine, so in one timezone.
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

// 1 to 7 March 2027 is Monday to Sunday.
const LAST_WEEK = { fromDate: '2027-02-22', toDate: '2027-02-28' };
const THIS_WEEK = { fromDate: '2027-03-01', toDate: '2027-03-07' };
const NEXT_WEEK = { fromDate: '2027-03-08', toDate: '2027-03-14' };

const ALL_DAY = [{ startTime: '07:00', endTime: '22:00' }];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

let dataDir: string;
let api: http.Server;
let apiUrl: string;

beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-calendar-'));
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

/** Sets the clock to a local time and leaves every timer real. */
const at = (local: string) => {
    jest.useFakeTimers({
        now: fromZonedTime(local, timezone),
        doNotFake: [
            'hrtime',
            'nextTick',
            'performance',
            'queueMicrotask',
            'setImmediate',
            'clearImmediate',
            'setInterval',
            'clearInterval',
            'setTimeout',
            'clearTimeout',
        ],
    });
};

const query = async <T = Record<string, unknown>>(statement: ReturnType<typeof sql>): Promise<T[]> => {
    const { db } = await import('@/libs/drizzleClient.lib');
    return (await db().execute(statement)).rows as T[];
};

const request = async (method: 'POST' | 'PATCH' | 'DELETE', route: string, payload?: unknown) => {
    const response = await fetch(`${apiUrl}${route}`, {
        method,
        headers: { 'content-type': 'application/json', 'x-timezone': timezone },
        body: payload ? JSON.stringify(payload) : undefined,
    });
    const body = (await response.json()) as { data: any };
    expect([200, 201]).toContain(response.status);
    return body.data;
};

const setFreeTime = (days: Record<string, { startTime: string; endTime: string }[]>) =>
    request('POST', '/schedule/preference', {
        studyPreferences: [],
        preferences: { studyDuration: null, studyMethods: [] },
        freeTime: days,
    });

const freeEveryDayBut = (busy: string[] = []) =>
    Object.fromEntries(DAYS.map(day => [day, busy.includes(day) ? [] : ALL_DAY]));

let lessons = 0;

/** A lesson with one flashcard due at the local time `due`. */
const dueCard = async (due: string) => {
    lessons += 1;
    const [{ topic_id: topicId }] = await query<{ topic_id: number }>(
        sql`insert into topics (user_id, name) values (1, ${`Lesson ${lessons}`}) returning topic_id`
    );
    const [{ flashcard_id: flashcardId }] = await query<{ flashcard_id: number }>(sql`
        insert into flashcards (topic_id, front, back) values (${topicId}, 'hola', 'hello') returning flashcard_id`);
    await query(sql`
        insert into item_spaced_repetition_tracking
            (item_id, user_id, topic_id, type, status, review_interval, next_review)
        values (${flashcardId}, 1, ${topicId}, 'flashcard', 'review', 2,
                ${fromZonedTime(due, timezone).toISOString()})`);
    return { topicId, flashcardId };
};

type Session = { topicId: number; startTime: string; amountItem: number };

const generate = (week = THIS_WEEK) => request('POST', '/schedule/generate', week);

/** The generated sessions as `topicId day`, in order. */
const days = (data: { schedules: Record<string, Session[]> }) =>
    Object.entries(data.schedules)
        .flatMap(([day, sessions]) => sessions.map(session => `${session.topicId} ${day}`))
        .sort();

beforeEach(async () => {
    at('2027-03-03T06:00:00'); // Wednesday
    await query(sql`delete from item_spaced_repetition_tracking`);
    await query(sql`delete from topics`);
    // Those deletes went past the API, and the generated week is memoised in this process: each test starts without it.
    const { cache } = await import('@/libs/cache/memoryCache');
    cache.delete('schedule-personal:');
    await setFreeTime(freeEveryDayBut());
});

afterEach(() => {
    jest.useRealTimers();
});

describe('overdue reviews', () => {
    it('puts what was missed before this week, or earlier in it, on today', async () => {
        const lastMonth = await dueCard('2027-02-10T09:00:00');
        const monday = await dueCard('2027-03-01T09:00:00');
        const friday = await dueCard('2027-03-05T09:00:00');

        const data = await generate();

        expect(days(data)).toEqual(
            [
                `${lastMonth.topicId} 2027-03-03`,
                `${monday.topicId} 2027-03-03`,
                `${friday.topicId} 2027-03-05`,
            ].sort()
        );
        expect(data.statistics).toMatchObject({ totalItems: 3, scheduledItems: 3, waitingItems: 0 });
    });

    it('leaves out a card that has been deleted since it fell due', async () => {
        const card = await dueCard('2027-02-24T09:00:00');

        await request('DELETE', `/topics/${card.topicId}/flashcards/v2`, { flashcards: [card.flashcardId] });

        expect(days(await generate())).toEqual([]);
    });

    it('leaves a week that does not hold today as it was', async () => {
        const lastWeek = await dueCard('2027-02-24T09:00:00');

        expect(days(await generate(LAST_WEEK))).toEqual([`${lastWeek.topicId} 2027-02-24`]);
        expect(days(await generate(NEXT_WEEK))).toEqual([]);
    });
});

describe('a day with no room', () => {
    it('moves its items to the next day with free time, although nothing is due then', async () => {
        await setFreeTime(freeEveryDayBut(['Thursday', 'Friday']));
        const thursday = await dueCard('2027-03-04T09:00:00');

        const data = await generate();

        expect(days(data)).toEqual([`${thursday.topicId} 2027-03-06`]);
        expect(data.statistics).toMatchObject({ totalItems: 1, scheduledItems: 1, waitingItems: 0 });
    });

    it('does the same for a day whose free time is too short to study in', async () => {
        await setFreeTime({ ...freeEveryDayBut(), Thursday: [{ startTime: '07:00', endTime: '07:20' }] });
        const thursday = await dueCard('2027-03-04T09:00:00');

        expect(days(await generate())).toEqual([`${thursday.topicId} 2027-03-05`]);
    });

    it('reports them as waiting when no day of the week is left', async () => {
        await setFreeTime(freeEveryDayBut(['Sunday']));
        const sunday = await dueCard('2027-03-07T09:00:00');

        const data = await generate();

        expect(data.schedules).toEqual({});
        expect(data.waitingTopics).toEqual([expect.objectContaining({ topicId: sunday.topicId, amountItem: 1 })]);
        expect(data.statistics).toMatchObject({ totalItems: 1, scheduledItems: 0, waitingItems: 1 });
    });
});

describe('a generated week, read again', () => {
    it('has no session of a deleted lesson', async () => {
        const kept = await dueCard('2027-03-04T09:00:00');
        const deleted = await dueCard('2027-03-04T09:00:00');
        expect(days(await generate())).toHaveLength(2);

        await request('DELETE', `/topics/${deleted.topicId}`);

        expect(days(await generate())).toEqual([`${kept.topicId} 2027-03-04`]);
    });

    it('follows a change of free time', async () => {
        const card = await dueCard('2027-03-04T09:00:00');
        expect(days(await generate())).toEqual([`${card.topicId} 2027-03-04`]);

        await setFreeTime(freeEveryDayBut(['Thursday']));

        expect(days(await generate())).toEqual([`${card.topicId} 2027-03-05`]);
    });

    it('drops what has been reviewed', async () => {
        const card = await dueCard('2027-03-03T05:00:00');
        expect(days(await generate())).toEqual([`${card.topicId} 2027-03-03`]);

        await request('PATCH', `/topics/${card.topicId}/flashcards/${card.flashcardId}/review`, { rating: 4 });

        expect(days(await generate()).filter(session => session.endsWith('2027-03-03'))).toEqual([]);
    });

    it('moves what was due yesterday to today once the day changes', async () => {
        const card = await dueCard('2027-03-03T09:00:00');
        at('2027-03-03T23:59:00');
        expect(days(await generate())).toEqual([`${card.topicId} 2027-03-03`]);

        at('2027-03-04T00:01:00');

        expect(days(await generate())).toEqual([`${card.topicId} 2027-03-04`]);
    });
});
