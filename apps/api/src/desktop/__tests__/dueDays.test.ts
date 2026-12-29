/**
 * A review interval of N days is due from the start of the Learner's Nth day, in the timezone the client sends, over
 * real HTTP on the Desktop App's database. Only the clock is faked.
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

const LOS_ANGELES = 'America/Los_Angeles'; // UTC-8 in early March 2027
const VIETNAM = 'Asia/Ho_Chi_Minh'; // UTC+7

let dataDir: string;
let api: http.Server;
let apiUrl: string;

beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-due-days-'));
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

afterEach(() => {
    jest.useRealTimers();
});

/** Sets the clock and leaves every timer real. */
const at = (instant: string) => {
    jest.useFakeTimers({
        now: new Date(instant),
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

const request = async (method: 'GET' | 'POST' | 'PATCH', route: string, timezone?: string, payload?: unknown) => {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (timezone) headers['x-timezone'] = timezone;
    const response = await fetch(`${apiUrl}${route}`, {
        method,
        headers,
        body: payload ? JSON.stringify(payload) : undefined,
    });
    const body = (await response.json()) as { data: any };
    expect([200, 201]).toContain(response.status);
    return body.data;
};

const createLesson = async (): Promise<number> => {
    const [row] = await query<{ topic_id: number }>(
        sql`insert into topics (user_id, name) values (1, 'Spanish') returning topic_id`
    );
    return row.topic_id;
};

const nextReviewOf = async (itemId: number, type: 'question' | 'flashcard'): Promise<string> => {
    const [row] = await query<{ next_review: string }>(sql`
        select next_review from item_spaced_repetition_tracking where item_id = ${itemId} and type = ${type}`);
    return new Date(row.next_review).toISOString();
};

const answerRight = async (timezone?: string) => {
    const topicId = await createLesson();
    const [{ question_id: questionId }] = await query<{ question_id: number }>(sql`
        insert into questions (topic_id, question_text, choices, correct_index, question_type, explain, hint)
        values (${topicId}, 'hola?', '{"hello","bye"}', 0, 'multiple-choice', 'It greets.', 'A greeting')
        returning question_id`);
    await request('POST', '/quiz/answers', timezone, {
        quizKey: randomUUID(),
        topicId,
        type: 'all',
        questionsCount: 1,
        answer: { questionId, correct: true, userAnswerIndex: 0, confidence: 2 },
    });
    return { topicId, questionId };
};

const addCard = async (
    topicId: number,
    tracking: { status: string; step: number | null; interval: number; nextReview: string; lastReviewed?: string }
): Promise<number> => {
    const [{ flashcard_id: flashcardId }] = await query<{ flashcard_id: number }>(sql`
        insert into flashcards (topic_id, front, back) values (${topicId}, 'hola', 'hello') returning flashcard_id`);
    await query(sql`
        insert into item_spaced_repetition_tracking
            (item_id, user_id, topic_id, type, status, step, review_interval, next_review, last_reviewed)
        values (${flashcardId}, 1, ${topicId}, 'flashcard', ${tracking.status}, ${tracking.step}, ${tracking.interval},
                ${tracking.nextReview}, ${tracking.lastReviewed ?? null})`);
    return flashcardId;
};

const review = (topicId: number, flashcardId: number, rating: number, timezone: string) =>
    request('PATCH', `/topics/${topicId}/flashcards/${flashcardId}/review`, timezone, { rating });

describe('quiz due dates', () => {
    it('makes a question answered in Los Angeles due at the start of the next day there', async () => {
        at('2027-03-04T17:00:00Z'); // 09:00 on 4 March
        const { questionId } = await answerRight(LOS_ANGELES);

        expect(await nextReviewOf(questionId, 'question')).toBe('2027-03-05T08:00:00.000Z');
    });

    it('makes a question answered late at night in Vietnam due at the start of the next day there', async () => {
        at('2027-03-04T16:30:00Z'); // 23:30 on 4 March
        const { questionId } = await answerRight(VIETNAM);

        expect(await nextReviewOf(questionId, 'question')).toBe('2027-03-04T17:00:00.000Z');
    });

    it('counts days in the timezone of the Local Service when the client names none', async () => {
        at('2027-03-04T12:00:00Z');
        const { questionId } = await answerRight();

        expect(await nextReviewOf(questionId, 'question')).toBe(new Date(2027, 2, 5).toISOString());
    });

    it('starts the day at 01:00 where the clocks skip midnight', async () => {
        at('2026-09-05T14:00:00Z'); // 10:00 on 5 September in Santiago, the day before the clocks go forward
        const { questionId } = await answerRight('America/Santiago');

        expect(await nextReviewOf(questionId, 'question')).toBe('2026-09-06T04:00:00.000Z');
    });
});

describe('flashcard due times', () => {
    it('makes a card reviewed in the evening due from the start of its day, not at the same hour', async () => {
        at('2027-03-04T14:00:00Z'); // 21:00 on 4 March in Vietnam
        const topicId = await createLesson();
        const cardId = await addCard(topicId, {
            status: 'learning',
            step: 1,
            interval: 0,
            nextReview: '2027-03-04T14:00:00Z',
        });

        const result = await review(topicId, cardId, 3, VIETNAM); // Good on the last step: 1 day

        expect(result.nextReview).toBe('2027-03-04T17:00:00.000Z');
        expect(await nextReviewOf(cardId, 'flashcard')).toBe('2027-03-04T17:00:00.000Z');
    });

    it('does the same for the longer interval of a card in review', async () => {
        at('2027-03-04T14:00:00Z');
        const topicId = await createLesson();
        const cardId = await addCard(topicId, {
            status: 'review',
            step: null,
            interval: 2,
            nextReview: '2027-03-03T17:00:00Z',
            lastReviewed: '2027-03-02T14:00:00Z',
        });

        const result = await review(topicId, cardId, 3, VIETNAM);

        const days = result.learningState.reviewInterval;
        expect(days).toBeGreaterThan(1);
        expect(result.nextReview).toBe(new Date(Date.UTC(2027, 2, 3 + days, 17)).toISOString());
    });

    it('keeps learning steps of minutes at the exact time', async () => {
        at('2027-03-04T14:00:00Z');
        const topicId = await createLesson();
        const cardId = await addCard(topicId, {
            status: 'learning',
            step: 0,
            interval: 0,
            nextReview: '2027-03-04T14:00:00Z',
        });

        const result = await review(topicId, cardId, 1, VIETNAM); // Again: 1 minute

        expect(result.nextReview).toBe('2027-03-04T14:01:00.000Z');
    });
});

describe('the calendar week', () => {
    const generate = (fromDate: string, toDate: string) =>
        request('POST', '/schedule/generate', VIETNAM, { fromDate, toDate });

    it('holds what is due from Monday to Sunday of the Learner, not of UTC', async () => {
        const topicId = await createLesson();
        // Monday 8 March 2027 at 03:00 in Vietnam, still Sunday in UTC.
        await addCard(topicId, { status: 'review', step: null, interval: 1, nextReview: '2027-03-07T20:00:00Z' });

        const thatWeek = await generate('2027-03-08', '2027-03-14');
        const weekBefore = await generate('2027-03-01', '2027-03-07');

        expect(Object.keys(thatWeek.schedules)).toEqual(['2027-03-08']);
        expect(weekBefore.schedules).toEqual({});
    });
});

describe('current learning progress', () => {
    it('counts a card due tomorrow as done, although tomorrow begins today in UTC', async () => {
        at('2027-03-04T02:00:00Z'); // 09:00 on 4 March in Vietnam
        const topicId = await createLesson();
        await addCard(topicId, {
            status: 'review',
            step: null,
            interval: 1,
            nextReview: '2027-03-04T17:00:00Z', // 00:00 on 5 March there
            lastReviewed: '2030-01-01T00:00:00Z', // the latest, so this lesson is the current one
        });
        await addCard(topicId, {
            status: 'review',
            step: null,
            interval: 1,
            nextReview: '2027-03-03T17:00:00Z', // due today
        });

        const { progress } = await request('GET', '/tracking/current-learning', VIETNAM);

        expect(progress).toMatchObject({ totalItems: 2, completedItems: 1, remain: 1 });
    });
});
