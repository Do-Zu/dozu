/**
 * The lesson quiz over real HTTP on the Desktop App's database: routes, validation, controller, service and
 * repositories. See docs/lesson-quiz.md.
 */
import express from 'express';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { startOfDay, subDays, addDays } from 'date-fns';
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
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-quiz-'));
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
    apiUrl = `http://127.0.0.1:${(api.address() as AddressInfo).port}/api/quiz`;
});

afterAll(async () => {
    api.closeAllConnections();
    await new Promise(resolve => api.close(resolve));
    const { stopDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await stopDesktopDatabase();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

// ----- what the lesson holds -----

const query = async <T = Record<string, unknown>>(statement: ReturnType<typeof sql>): Promise<T[]> => {
    const { db } = await import('@/libs/drizzleClient.lib');
    return (await db().execute(statement)).rows as T[];
};

/** Each test has its own lesson, so they share one database without seeing each other. */
const createLesson = async (): Promise<number> => {
    const [row] = await query<{ topic_id: number }>(
        sql`insert into topics (user_id, name) values (1, 'Spanish') returning topic_id`
    );
    return row.topic_id;
};

const addQuestion = async (topicId: number, text = 'hola?'): Promise<number> => {
    const [row] = await query<{ question_id: number }>(sql`
        insert into questions (topic_id, question_text, choices, correct_index, question_type, explain, hint)
        values (${topicId}, ${text}, '{"hello","bye"}', 0, 'multiple-choice', 'It greets.', 'A greeting')
        returning question_id`);
    return row.question_id;
};

const addQuestions = async (topicId: number, count: number): Promise<number[]> => {
    const ids: number[] = [];
    for (let i = 0; i < count; i++) ids.push(await addQuestion(topicId));
    return ids;
};

const now = () => new Date();
const yesterday = () => subDays(now(), 1);
const tomorrow = () => addDays(now(), 1);

interface Tracking {
    status?: 'learning' | 'review' | 'relearning';
    easinessFactor?: string;
    repetitionNumber?: number;
    nextReview?: Date;
    lastReviewed?: Date;
}

/** A question the Learner has answered before. By default it rests: reviewed yesterday, due tomorrow. */
const answeredBefore = async (topicId: number, tracking: Tracking = {}): Promise<number> => {
    const questionId = await addQuestion(topicId);
    const {
        status = 'review',
        easinessFactor = '2.50',
        repetitionNumber = 1,
        nextReview = tomorrow(),
        lastReviewed = yesterday(),
    } = tracking;
    await query(sql`
        insert into item_spaced_repetition_tracking
            (item_id, user_id, topic_id, type, status, easiness_factor, repetition_number, next_review, last_reviewed)
        values (${questionId}, 1, ${topicId}, 'question', ${status}, ${easinessFactor}, ${repetitionNumber},
                ${nextReview.toISOString()}, ${lastReviewed.toISOString()})`);
    return questionId;
};

// ----- the API -----

const get = async (route: string) => {
    const response = await fetch(`${apiUrl}${route}`);
    const body = (await response.json()) as { data: any };
    return { status: response.status, data: body.data };
};

const post = async (route: string, payload: unknown) => {
    const response = await fetch(`${apiUrl}${route}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
    });
    const body = (await response.json()) as { data: any };
    return { status: response.status, data: body.data };
};

const next = async (topicId: number, type: string, length?: number | 'all') => {
    const response = await get(`/next?topicId=${topicId}&type=${type}${length ? `&length=${length}` : ''}`);
    expect(response.status).toBe(200);
    return response.data;
};

const ids = (data: { questions: { questionId: number }[] }) =>
    data.questions.map(q => q.questionId).sort((a, b) => a - b);
const sorted = (...list: number[]) => [...list].sort((a, b) => a - b);

/** One question in each state a lesson can be in. */
const mixedLesson = async () => {
    const topicId = await createLesson();
    return {
        topicId,
        resting: await answeredBefore(topicId),
        fresh: await addQuestion(topicId),
        weak: await answeredBefore(topicId, { status: 'learning', easinessFactor: '1.80' }),
        wrong: await answeredBefore(topicId, { status: 'relearning', repetitionNumber: 0 }),
        dueReview: await answeredBefore(topicId, { status: 'review', nextReview: yesterday() }),
    };
};

describe('GET /quiz/next: Smart mix', () => {
    it('fills from due, then wrong, then weak, then new, and leaves out what is resting', async () => {
        const lesson = await mixedLesson();

        expect(ids(await next(lesson.topicId, 'smart', 1))).toEqual([lesson.dueReview]);
        expect(ids(await next(lesson.topicId, 'smart', 2))).toEqual(sorted(lesson.dueReview, lesson.wrong));
        expect(ids(await next(lesson.topicId, 'smart', 3))).toEqual(
            sorted(lesson.dueReview, lesson.wrong, lesson.weak)
        );
        expect(ids(await next(lesson.topicId, 'smart', 'all'))).toEqual(
            sorted(lesson.dueReview, lesson.wrong, lesson.weak, lesson.fresh)
        );
    });

    it('leaves out wrong and weak questions answered today (local day), but never a due one', async () => {
        const topicId = await createLesson();
        const startOfToday = startOfDay(now());
        const lastNight = new Date(startOfToday.getTime() - 1);
        await answeredBefore(topicId, { status: 'relearning', lastReviewed: startOfToday });
        await answeredBefore(topicId, {
            status: 'learning',
            easinessFactor: '1.50',
            repetitionNumber: 0,
            lastReviewed: now(),
        });
        const wrongLastNight = await answeredBefore(topicId, { status: 'relearning', lastReviewed: lastNight });
        const dueToday = await answeredBefore(topicId, {
            status: 'relearning',
            nextReview: yesterday(),
            lastReviewed: now(),
        });

        expect(ids(await next(topicId, 'smart'))).toEqual(sorted(wrongLastNight, dueToday));
        // Only the Smart mix leaves them out: the Wrong and Weak types still serve them.
        expect((await next(topicId, 'wrong')).questions).toHaveLength(3);
        expect((await next(topicId, 'weak')).questions).toHaveLength(1);
    });

    it('says when nothing is left to study, and when the next review is', async () => {
        const topicId = await createLesson();
        const soon = addDays(startOfDay(now()), 2);
        await answeredBefore(topicId, { nextReview: addDays(startOfDay(now()), 6) });
        await answeredBefore(topicId, { nextReview: soon });

        expect(await next(topicId, 'smart')).toEqual({
            type: 'smart',
            questions: [],
            hasQuestions: true,
            nextReview: soon.toISOString(),
        });
    });

    it('says when the lesson has no questions at all', async () => {
        const topicId = await createLesson();

        expect(await next(topicId, 'smart')).toEqual({
            type: 'smart',
            questions: [],
            hasQuestions: false,
            nextReview: null,
        });
    });
});

describe('GET /quiz/next: the other types', () => {
    it('serves the questions of the chosen type', async () => {
        const lesson = await mixedLesson();
        const { topicId, resting, fresh, weak, wrong, dueReview } = lesson;

        expect(ids(await next(topicId, 'all'))).toEqual(sorted(resting, fresh, weak, wrong, dueReview));
        expect(ids(await next(topicId, 'new'))).toEqual([fresh]);
        expect(ids(await next(topicId, 'learning'))).toEqual([weak]);
        expect(ids(await next(topicId, 'review'))).toEqual([dueReview]);
        expect(ids(await next(topicId, 'weak'))).toEqual([weak]);
        expect(ids(await next(topicId, 'wrong'))).toEqual([wrong]);
        expect(ids(await next(topicId, 'due'))).toEqual([dueReview]);
    });

    it('calls a question weak only below 2.0 easiness and below two right answers in a row', async () => {
        const topicId = await createLesson();
        const weak = await answeredBefore(topicId, { easinessFactor: '1.99', repetitionNumber: 1 });
        await answeredBefore(topicId, { easinessFactor: '2.00', repetitionNumber: 0 });
        await answeredBefore(topicId, { easinessFactor: '1.30', repetitionNumber: 2 });

        expect(ids(await next(topicId, 'weak'))).toEqual([weak]);
    });

    it('cuts to the length, 10 unless asked, except for due, which serves everything due', async () => {
        const topicId = await createLesson();
        await addQuestions(topicId, 12);
        for (let i = 0; i < 11; i++) await answeredBefore(topicId, { nextReview: yesterday() });

        expect((await next(topicId, 'all')).questions).toHaveLength(10);
        expect((await next(topicId, 'new', 5)).questions).toHaveLength(5);
        expect((await next(topicId, 'new', 'all')).questions).toHaveLength(12);
        expect((await next(topicId, 'due', 1)).questions).toHaveLength(11);
    });

    it('shuffles', async () => {
        const topicId = await createLesson();
        await addQuestions(topicId, 8);

        const orders = new Set<string>();
        for (let i = 0; i < 5; i++) {
            orders.add((await next(topicId, 'all')).questions.map((q: { questionId: number }) => q.questionId).join());
        }

        expect(orders.size).toBeGreaterThan(1);
    });

    it('gives each question the fields the quiz screen reads', async () => {
        const topicId = await createLesson();
        const questionId = await addQuestion(topicId);

        expect((await next(topicId, 'all')).questions).toEqual([
            {
                questionId,
                topicId,
                questionText: 'hola?',
                choices: ['hello', 'bye'],
                correctIndex: 0,
                questionType: 'multiple-choice',
                explain: 'It greets.',
                hint: 'A greeting',
                createdAt: expect.any(String),
            },
        ]);
    });

    it('refuses an unknown type, a length below 1 and a topic that does not exist', async () => {
        const topicId = await createLesson();

        for (const route of [
            `/next?topicId=${topicId}&type=initial`,
            `/next?topicId=${topicId}`,
            `/next?topicId=${topicId}&type=all&length=0`,
            `/next?topicId=${topicId}&type=all&length=2.5`,
            `/next?topicId=999999&type=all`,
        ]) {
            expect([route, (await get(route)).status]).toEqual([route, 400]);
        }
    });
});

describe('GET /quiz/counts', () => {
    it('counts each type, and each count is what that type serves with length=all', async () => {
        const { topicId } = await mixedLesson();
        // A second lesson must not be counted.
        await mixedLesson();
        await answeredBefore(topicId, { status: 'relearning', nextReview: yesterday(), lastReviewed: now() });
        await answeredBefore(topicId, { status: 'review', easinessFactor: '1.40', repetitionNumber: 3 });

        const { status, data: counts } = await get(`/counts?topicId=${topicId}`);

        expect(status).toBe(200);
        expect(counts).toEqual({ all: 7, new: 1, learning: 1, review: 1, weak: 1, wrong: 2, due: 2 });
        for (const [type, count] of Object.entries(counts)) {
            expect([type, (await next(topicId, type, 'all')).questions.length]).toEqual([type, count]);
        }
    });

    it('refuses a topic that does not exist', async () => {
        expect((await get('/counts?topicId=999999')).status).toBe(400);
    });
});

describe('GET /quiz/generate', () => {
    it('lists every question of the lesson for the Overview, whatever its state', async () => {
        const { topicId, resting, fresh, weak, wrong, dueReview } = await mixedLesson();
        await mixedLesson();

        const { status, data: questions } = await get(`/generate?topicId=${topicId}&type=initial`);

        expect(status).toBe(200);
        expect(ids({ questions })).toEqual(sorted(resting, fresh, weak, wrong, dueReview));
    });
});

describe('the endpoints of the old quiz screen', () => {
    it.each([
        ['POST', '/create'],
        ['POST', '/submit'],
        ['GET', '/recommend?topicId=1'],
        ['GET', '/statistics?topicId=1'],
        ['GET', '/1'],
    ])('are gone: %s %s', async (method, route) => {
        expect((await fetch(`${apiUrl}${route}`, { method })).status).toBe(404);
    });
});

// ----- saving answers -----

interface Answer {
    questionId: number;
    correct: boolean;
    userAnswerIndex?: number | null;
    userAnswerText?: string | null;
    confidence?: 1 | 2 | 3;
}

/** One quiz as the client sees it: a random key, sent with every answer. A right answer is sent with confidence 2. */
const startQuiz = (topicId: number, questionsCount: number, type = 'smart') => {
    const quizKey = randomUUID();
    return {
        quizKey,
        answer: ({ questionId, correct, ...rest }: Answer, overrides: Record<string, unknown> = {}) =>
            post('/answers', {
                quizKey,
                topicId,
                type,
                questionsCount,
                answer: {
                    questionId,
                    correct,
                    userAnswerIndex: correct ? 0 : 1,
                    ...(correct ? { confidence: 2 } : {}),
                    ...rest,
                },
                ...overrides,
            }),
    };
};

const trackingOf = (questionId: number) =>
    query(sql`
        select status, easiness_factor, repetition_number
        from item_spaced_repetition_tracking where item_id = ${questionId} and type = 'question'`);

/** Everything a quiz of this lesson has stored. */
const storedFor = async (topicId: number) => ({
    quizzes: await query(sql`select quiz_id, name, type from quizzes where topic_id = ${topicId}`),
    results: await query(sql`
        select r.correct_answers_count, r.questions_count, r.finished_at is not null as finished
        from quiz_result r join quizzes q on q.quiz_id = r.quiz_id where q.topic_id = ${topicId}`),
    answers: await query(sql`
        select a.question_id, a.correct, a.user_answer_index, a.user_answer_text
        from question_result a join quizzes q on q.quiz_id = a.quiz_id
        where q.topic_id = ${topicId} order by a.question_id`),
});

const pointsFor = (quizId: number) =>
    query(sql`select points from point_transactions where related_type = 'quiz' and related_id = ${quizId}`);

const progressFor = (topicId: number) =>
    query(
        sql`select status, score, metadata->'answers' as answers from progress where topic_id = ${topicId} and content_type = 'quiz'`
    );

/** What the profile reads, straight from the service. */
const statisticsOf = async (topicId: number) => {
    const { quizService } = await import('@/services/quiz/quiz.service');
    return quizService.getQuizStatistics(topicId);
};

/** Makes the database itself refuse a write, to see what the rest of the request leaves behind. */
const refuseInserts = async (table: string, condition: string) => {
    await query(
        sql.raw(`
        create or replace function refuse_insert() returns trigger language plpgsql as
        $$ begin raise exception 'refused by the test'; end $$`)
    );
    await query(
        sql.raw(
            `create trigger refuse_insert before insert on ${table} for each row when (${condition}) execute function refuse_insert()`
        )
    );
    return () => query(sql.raw(`drop trigger refuse_insert on ${table}`));
};

describe('POST /quiz/answers', () => {
    it('creates the quiz with its first answer, and stores the answer and the review date', async () => {
        const topicId = await createLesson();
        const [first, second] = await addQuestions(topicId, 2);

        const { status, data } = await startQuiz(topicId, 2).answer({ questionId: first, correct: true });

        expect(status).toBe(200);
        expect(data).toEqual({ quizId: expect.any(Number), quizResultId: expect.any(Number), finished: false });
        expect(await storedFor(topicId)).toEqual({
            quizzes: [{ quiz_id: data.quizId, name: 'Smart mix', type: 'smart' }],
            results: [{ correct_answers_count: 1, questions_count: 2, finished: false }],
            answers: [{ question_id: first, correct: true, user_answer_index: 0, user_answer_text: null }],
        });
        expect(await trackingOf(first)).toEqual([
            { status: 'learning', easiness_factor: '2.50', repetition_number: 1 },
        ]);
        expect(await trackingOf(second)).toEqual([]);
    });

    it('finishes the quiz with its last planned answer', async () => {
        const topicId = await createLesson();
        const [first, second] = await addQuestions(topicId, 2);
        const quiz = startQuiz(topicId, 2);

        const one = await quiz.answer({ questionId: first, correct: true });
        const two = await quiz.answer({
            questionId: second,
            correct: false,
            userAnswerIndex: null,
            userAnswerText: 'adiós',
        });

        expect(two.data).toEqual({ quizId: one.data.quizId, quizResultId: one.data.quizResultId, finished: true });
        const stored = await storedFor(topicId);
        expect(stored.results).toEqual([{ correct_answers_count: 1, questions_count: 2, finished: true }]);
        expect(stored.answers[1]).toEqual({
            question_id: second,
            correct: false,
            user_answer_index: null,
            user_answer_text: 'adiós',
        });
    });

    it.each([
        ['a right answer (confidence 2)', true, 2, '2.50'],
        ['a guess (confidence 1)', true, 1, '2.36'],
        ['a wrong answer', false, undefined, '1.96'],
    ] as const)('moves the review by the confidence: %s', async (_label, correct, confidence, easinessFactor) => {
        const topicId = await createLesson();
        const questionId = await addQuestion(topicId);

        await startQuiz(topicId, 1).answer({ questionId, correct, confidence });

        expect(await trackingOf(questionId)).toEqual([expect.objectContaining({ easiness_factor: easinessFactor })]);
    });

    it('refuses a right answer without a confidence, and stores nothing', async () => {
        const topicId = await createLesson();
        const questionId = await addQuestion(topicId);

        const { status } = await startQuiz(topicId, 1).answer({ questionId, correct: true, confidence: undefined });

        expect(status).toBe(400);
        expect(await storedFor(topicId)).toEqual({ quizzes: [], results: [], answers: [] });
        expect(await trackingOf(questionId)).toEqual([]);
    });

    it('refuses a question of another topic, a topic that does not exist, and a key used by another lesson', async () => {
        const topicId = await createLesson();
        const questionId = await addQuestion(topicId);
        const otherTopicId = await createLesson();
        const otherQuestionId = await addQuestion(otherTopicId);
        const quiz = startQuiz(topicId, 2);

        expect((await quiz.answer({ questionId: otherQuestionId, correct: true })).status).toBe(400);
        expect((await quiz.answer({ questionId: 999999, correct: true })).status).toBe(400);
        expect((await quiz.answer({ questionId, correct: true }, { topicId: 999999 })).status).toBe(400);
        expect(await storedFor(topicId)).toEqual({ quizzes: [], results: [], answers: [] });

        expect((await quiz.answer({ questionId, correct: true })).status).toBe(200);
        const reused = await quiz.answer({ questionId: otherQuestionId, correct: true }, { topicId: otherTopicId });
        expect(reused.status).toBe(400);
        expect((await storedFor(otherTopicId)).answers).toEqual([]);
    });

    it('changes nothing when the same question is sent again, and replies the same', async () => {
        const topicId = await createLesson();
        const [first] = await addQuestions(topicId, 2);
        const quiz = startQuiz(topicId, 2);

        const sent = await quiz.answer({ questionId: first, correct: true });
        const stored = await storedFor(topicId);
        const retried = await quiz.answer({ questionId: first, correct: false });

        expect(retried).toEqual(sent);
        expect(await storedFor(topicId)).toEqual(stored);
        expect(await trackingOf(first)).toEqual([
            { status: 'learning', easiness_factor: '2.50', repetition_number: 1 },
        ]);
    });

    it('creates one quiz when the first answer arrives twice at once', async () => {
        const topicId = await createLesson();
        const [first] = await addQuestions(topicId, 2);
        const quiz = startQuiz(topicId, 2);

        const [a, b] = await Promise.all([1, 2].map(() => quiz.answer({ questionId: first, correct: true })));

        expect(a).toEqual(b);
        const stored = await storedFor(topicId);
        expect([stored.quizzes.length, stored.results.length, stored.answers.length]).toEqual([1, 1, 1]);
    });

    it('keeps the planned number of the first answer', async () => {
        const topicId = await createLesson();
        const [first, second] = await addQuestions(topicId, 2);
        const quiz = startQuiz(topicId, 2);
        await quiz.answer({ questionId: first, correct: true });

        const { data } = await quiz.answer({ questionId: second, correct: true }, { questionsCount: 9 });

        expect(data.finished).toBe(true);
        expect((await storedFor(topicId)).results).toEqual([
            { correct_answers_count: 2, questions_count: 2, finished: true },
        ]);
    });

    it('refuses a new question once the quiz is finished, but still replies to a repeated one', async () => {
        const topicId = await createLesson();
        const [first, second] = await addQuestions(topicId, 2);
        const quiz = startQuiz(topicId, 1);
        const sent = await quiz.answer({ questionId: first, correct: true });

        expect((await quiz.answer({ questionId: second, correct: true })).status).toBe(400);
        expect((await storedFor(topicId)).answers).toHaveLength(1);
        expect(await trackingOf(second)).toEqual([]);
        expect(await quiz.answer({ questionId: first, correct: true })).toEqual(sent);
    });

    it('stores nothing when a step fails, so the answer can be sent again', async () => {
        const topicId = await createLesson();
        const questionId = await addQuestion(topicId);
        const quiz = startQuiz(topicId, 1);
        // The review date is the last thing the answer writes before the quiz is marked finished.
        const allow = await refuseInserts('item_spaced_repetition_tracking', `new.item_id = ${questionId}`);

        const failed = await quiz.answer({ questionId, correct: true });
        await allow();

        expect(failed.status).toBe(500);
        expect(await storedFor(topicId)).toEqual({ quizzes: [], results: [], answers: [] });
        expect((await quiz.answer({ questionId, correct: true })).data.finished).toBe(true);
    });

    it('records points and lesson progress once, when the quiz is finished', async () => {
        const topicId = await createLesson();
        const [first, second] = await addQuestions(topicId, 2);
        const quiz = startQuiz(topicId, 2);

        const { data } = await quiz.answer({ questionId: first, correct: true });
        expect([await pointsFor(data.quizId), await progressFor(topicId)]).toEqual([[], []]);

        await quiz.answer({ questionId: second, correct: true });
        await quiz.answer({ questionId: second, correct: true });
        await quiz.answer({ questionId: first, correct: true });

        expect(await pointsFor(data.quizId)).toEqual([{ points: 30 }]);
        expect(await progressFor(topicId)).toEqual([
            { status: 'completed', score: 100, answers: { score: 100, correctAnswersCount: 2, totalQuestions: 2 } },
        ]);
    });

    it('still saves the last answer when recording points fails', async () => {
        const topicId = await createLesson();
        const questionId = await addQuestion(topicId);
        const allow = await refuseInserts('point_transactions', `new.related_type = 'quiz'`);

        const { status, data } = await startQuiz(topicId, 1).answer({ questionId, correct: true });
        await allow();

        expect([status, data.finished]).toEqual([200, true]);
        expect((await storedFor(topicId)).results).toEqual([
            { correct_answers_count: 1, questions_count: 1, finished: true },
        ]);
    });

    it('lets a question stop being weak after two right answers in a row', async () => {
        const topicId = await createLesson();
        const questionId = await answeredBefore(topicId, {
            status: 'relearning',
            easinessFactor: '1.50',
            repetitionNumber: 0,
        });
        const weakCount = async () => (await get(`/counts?topicId=${topicId}`)).data.weak;

        await startQuiz(topicId, 1).answer({ questionId, correct: true });
        expect(await weakCount()).toBe(1);

        await startQuiz(topicId, 1).answer({ questionId, correct: true });
        expect(await weakCount()).toBe(0);
    });
});

describe('reading past quizzes', () => {
    it('lists each quiz with its name, type and progress, newest first', async () => {
        const topicId = await createLesson();
        const [first, second] = await addQuestions(topicId, 2);
        const finished = await startQuiz(topicId, 1, 'new').answer({ questionId: first, correct: true });
        const unfinished = await startQuiz(topicId, 2, 'all').answer({ questionId: second, correct: false });

        const { data } = await get(`/history?topicId=${topicId}`);

        expect(data).toEqual([
            {
                quizResultId: unfinished.data.quizResultId,
                quizId: unfinished.data.quizId,
                name: 'All questions',
                type: 'all',
                correctAnswersCount: 0,
                questionsCount: 2,
                answeredCount: 1,
                timeReviewed: expect.any(String),
                finishedAt: null,
            },
            {
                quizResultId: finished.data.quizResultId,
                quizId: finished.data.quizId,
                name: 'New',
                type: 'new',
                correctAnswersCount: 1,
                questionsCount: 1,
                answeredCount: 1,
                timeReviewed: expect.any(String),
                finishedAt: expect.any(String),
            },
        ]);
    });

    it('gives a result with the answers given', async () => {
        const topicId = await createLesson();
        const [first] = await addQuestions(topicId, 2);
        const { data: saved } = await startQuiz(topicId, 2, 'wrong').answer({
            questionId: first,
            correct: false,
            userAnswerIndex: null,
            userAnswerText: 'adiós',
        });

        const { data } = await get(`/history/${saved.quizResultId}`);

        expect(data).toEqual({
            quizResultId: saved.quizResultId,
            quizId: saved.quizId,
            name: 'Wrong',
            type: 'wrong',
            correctAnswersCount: 0,
            questionsCount: 2,
            answeredCount: 1,
            timeReviewed: expect.any(String),
            finishedAt: null,
            questions: [
                {
                    questionId: first,
                    questionText: 'hola?',
                    choices: ['hello', 'bye'],
                    correctIndex: 0,
                    questionType: 'multiple-choice',
                    explain: 'It greets.',
                    userAnswerCorrect: false,
                    userAnswerIndex: null,
                    userAnswerText: 'adiós',
                },
            ],
        });
    });

    it('leaves an unfinished quiz out of the statistics', async () => {
        const topicId = await createLesson();
        const [first, second, third] = await addQuestions(topicId, 3);
        const unfinished = await startQuiz(topicId, 2).answer({ questionId: first, correct: false });

        expect((await statisticsOf(topicId)).totalQuizzes).toBe(0);
        expect([await pointsFor(unfinished.data.quizId), await progressFor(topicId)]).toEqual([[], []]);

        await startQuiz(topicId, 1).answer({ questionId: second, correct: true });
        await startQuiz(topicId, 3).answer({ questionId: third, correct: false });

        expect(await statisticsOf(topicId)).toEqual({
            totalQuizzes: 1,
            averageScore: 100,
            perfectScoreCount: 1,
            averageQuestionsPerQuiz: 1,
        });
    });

    it('shows a quiz from before quizzes had a type under its saved name, and counts it', async () => {
        const topicId = await createLesson();
        const questionId = await addQuestion(topicId);
        const [{ quiz_id: quizId }] = await query<{ quiz_id: number }>(
            sql`insert into quizzes (topic_id, name) values (${topicId}, 'Old style') returning quiz_id`
        );
        await query(sql`
            insert into quiz_result
                (quiz_id, user_id, correct_answers_count, questions_count, time_reviewed, finished_at)
            values (${quizId}, 1, 1, 1, now(), now())`);
        await query(sql`
            insert into question_result (quiz_id, question_id, user_id, correct, user_answer_index, answered_at)
            values (${quizId}, ${questionId}, 1, true, 0, now())`);

        expect((await get(`/history?topicId=${topicId}`)).data).toEqual([
            expect.objectContaining({
                name: 'Old style',
                type: null,
                answeredCount: 1,
                finishedAt: expect.any(String),
            }),
        ]);
        expect((await statisticsOf(topicId)).totalQuizzes).toBe(1);
    });
});
