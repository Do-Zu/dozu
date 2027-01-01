import { describe, expect, it } from 'vitest';
import {
    computeLessonToday,
    daysFromToday,
    getFlashcardProgress,
    getLastQuizScore,
    ITrackingRow,
} from '../lessonToday.utils';

// Tuesday 22 December 2026, 10:00 local time. Every date below is built from local parts so the tests do not
// depend on the machine's time zone.
const now = new Date(2026, 11, 22, 10, 0);
const at = (day: number, hour = 12, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();

let nextId = 1;
const row = (type: 'flashcard' | 'question', status: string, nextReview: string, lastReviewed: string | null = null) =>
    ({ itemId: nextId++, type, status, nextReview, lastReviewed }) satisfies ITrackingRow;
const card = (status: string, nextReview: string, lastReviewed: string | null = null) =>
    row('flashcard', status, nextReview, lastReviewed);
const question = (status: string, nextReview: string, lastReviewed: string | null = null) =>
    row('question', status, nextReview, lastReviewed);

function lesson(
    cards: ITrackingRow[],
    questions: ITrackingRow[] = [],
    extra: { untracked?: number; unanswered?: number } = {},
) {
    return computeLessonToday({
        now,
        flashcardIds: [...cards.map((c) => c.itemId), ...Array.from({ length: extra.untracked ?? 0 }, () => nextId++)],
        flashcardRows: cards,
        questionIds: [
            ...questions.map((q) => q.itemId),
            ...Array.from({ length: extra.unanswered ?? 0 }, () => nextId++),
        ],
        questionRows: questions,
    });
}

const task = (result: ReturnType<typeof lesson>, kind: string) => result.tasks.find((t) => t.kind === kind);

describe('nothing yet', () => {
    it('has no tasks when the lesson has no cards and no questions', () => {
        const result = lesson([]);
        expect(result.state).toBe('empty');
        expect(result.tasks).toEqual([]);
    });
});

describe('flashcards due', () => {
    it('counts reviewed cards due now and cards inside the 20 minute look-ahead', () => {
        const result = lesson([
            card('review', at(22, 9, 0)),
            card('learning', at(22, 10, 15)),
            card('relearning', at(22, 10, 21)),
        ]);
        expect(task(result, 'flashcardReview')?.count).toBe(2);
        expect(result.state).toBe('todo');
        expect(result.todoCount).toBe(1);
    });

    it('marks cards due before today as overdue and not the ones due earlier today', () => {
        const result = lesson([card('review', at(20)), card('review', at(21, 23, 0)), card('review', at(22, 8, 0))]);
        const review = task(result, 'flashcardReview');
        expect(review?.count).toBe(3);
        expect(review?.overdue).toBe(2);
    });

    it('does not count new cards as due reviews', () => {
        const result = lesson([card('new', at(22, 9, 0))]);
        expect(task(result, 'flashcardReview')?.count).toBe(0);
        expect(task(result, 'newCards')?.count).toBe(1);
    });

    it('counts cards due later today separately, and not cards due tomorrow', () => {
        const result = lesson([
            card('review', at(22, 18, 0)),
            card('review', at(22, 23, 59)),
            card('review', at(23, 0, 0)),
        ]);
        expect(task(result, 'flashcardReview')?.count).toBe(0);
        expect(result.laterToday).toBe(2);
    });
});

describe('cards that were never opened', () => {
    it('counts cards without a tracking row as new', () => {
        const result = lesson([], [], { untracked: 5 });
        expect(result.hasFlashcards).toBe(true);
        expect(task(result, 'newCards')?.count).toBe(5);
        expect(getFlashcardProgress({ now, flashcardIds: [1, 2, 3, 4, 5], flashcardRows: [] })).toEqual({
            total: 5,
            reviewed: 0,
            due: 0,
            notStarted: 5,
        });
    });
});

describe('cards that were deleted', () => {
    it('ignores tracking rows whose card no longer exists', () => {
        const kept = card('review', at(21));
        const deleted = card('review', at(20));
        const input = {
            now,
            flashcardIds: [kept.itemId],
            flashcardRows: [kept, deleted],
            questionIds: [],
            questionRows: [],
        };
        expect(task(computeLessonToday(input), 'flashcardReview')?.count).toBe(1);
        expect(getFlashcardProgress(input)).toEqual({ total: 1, reviewed: 0, due: 1, notStarted: 0 });
    });
});

describe('new cards', () => {
    it('shows every card the study screen serves, when the daily limit allows more than 20', () => {
        const cards = Array.from({ length: 35 }, () => card('new', at(22, 9, 0)));
        const result = lesson(cards);
        expect(task(result, 'newCards')?.count).toBe(35);
        expect(task(result, 'newCards')?.optional).toBe(true);
    });

    it('does not make the lesson "to do" on their own', () => {
        const result = lesson([card('new', at(22, 9, 0))]);
        expect(result.todoCount).toBe(0);
        expect(result.state).toBe('idle');
    });
});

describe('daily card limits', () => {
    /** The lesson when the study screen serves only `served`, with `reviewCardsLeft` reviews allowed today. */
    function limited(cards: ITrackingRow[], served: ITrackingRow[], reviewCardsLeft: number) {
        return computeLessonToday({
            now,
            flashcardIds: cards.map((c) => c.itemId),
            flashcardRows: cards,
            questionIds: [],
            questionRows: [],
            served: { cardIds: served.map((c) => c.itemId), reviewCardsLeft },
        });
    }

    it('counts only the cards the study screen serves', () => {
        const reviews = [card('review', at(20)), card('review', at(21)), card('review', at(22, 9, 0))];
        const fresh = [card('new', at(22, 9, 0)), card('new', at(22, 9, 0))];
        const result = limited([...reviews, ...fresh], [reviews[0], fresh[0]], 1);

        expect(task(result, 'flashcardReview')).toMatchObject({ count: 1, overdue: 1 });
        expect(task(result, 'newCards')?.count).toBe(1);
    });

    it('is done, with the next review tomorrow, once the review limit is used up', () => {
        const cards = [card('review', at(24), at(22, 8, 0)), card('review', at(21))];
        const result = limited(cards, [], 0);

        expect(result.state).toBe('done');
        expect(result.nextDue).toEqual(new Date(2026, 11, 23));
    });

    it('promises later today only the reviews there is room for, and every card being learned', () => {
        const cards = [
            card('review', at(22, 9, 0)),
            card('review', at(22, 18, 0)),
            card('review', at(22, 19, 0)),
            card('learning', at(22, 20, 0)),
        ];

        expect(limited(cards, [cards[0]], 2).laterToday).toBe(2);
        expect(limited(cards, [cards[0]], 1).laterToday).toBe(1);
    });
});

describe('quiz questions', () => {
    it('counts answered questions due now whatever their status', () => {
        const result = lesson(
            [],
            [
                question('review', at(22, 9, 0)),
                question('learning', at(22, 9, 30)),
                question('relearning', at(21, 8, 0)),
                question('review', at(22, 10, 5)),
            ],
        );
        const quiz = task(result, 'quizDue');
        expect(quiz?.count).toBe(3);
        expect(quiz?.overdue).toBe(1);
        expect(result.laterToday).toBe(1);
    });

    it('does not count questions that were never answered', () => {
        const result = lesson([], [], { unanswered: 4 });
        expect(result.hasQuestions).toBe(true);
        expect(task(result, 'quizDue')?.count).toBe(0);
        expect(result.state).toBe('idle');
    });

    it('ignores tracking rows whose question no longer exists', () => {
        const orphan = question('review', at(20));
        const result = computeLessonToday({
            now,
            flashcardIds: [],
            flashcardRows: [],
            questionIds: [orphan.itemId + 100],
            questionRows: [orphan],
        });
        expect(task(result, 'quizDue')?.count).toBe(0);
    });
});

describe('done', () => {
    it('is done when nothing is due and something was reviewed today', () => {
        const result = lesson([card('review', at(24), at(22, 8, 0))]);
        expect(result.state).toBe('done');
        expect(result.reviewedToday).toBe(true);
        expect(result.nextDue?.toISOString()).toBe(at(24));
    });

    it('counts a question reviewed today as well', () => {
        const result = lesson([card('review', at(30), at(1))], [question('review', at(25), at(22, 7, 0))]);
        expect(result.state).toBe('done');
        expect(result.nextDue?.toISOString()).toBe(at(25));
    });

    it('is idle, not done, when nothing is due and nothing was reviewed today', () => {
        const result = lesson([card('review', at(24), at(20))]);
        expect(result.state).toBe('idle');
        expect(result.nextDue?.toISOString()).toBe(at(24));
    });

    it('is still "to do" when something is due, even if something else was reviewed today', () => {
        const result = lesson([card('review', at(24), at(22, 8, 0)), card('review', at(21))]);
        expect(result.state).toBe('todo');
    });

    it('has no next due date when nothing is scheduled', () => {
        expect(lesson([card('new', at(22, 9, 0))]).nextDue).toBeNull();
    });
});

describe('flashcard progress', () => {
    it('splits the lesson into reviewed, due and not started', () => {
        const rows = [
            card('review', at(25)),
            card('learning', at(22, 18, 0)),
            card('review', at(21)),
            card('relearning', at(22, 10, 10)),
            card('new', at(22, 9, 0)),
            card('new', at(22, 9, 0)),
        ];
        const progress = getFlashcardProgress({ now, flashcardIds: rows.map((r) => r.itemId), flashcardRows: rows });
        expect(progress).toEqual({ total: 6, reviewed: 2, due: 2, notStarted: 2 });
        expect(progress.reviewed + progress.due + progress.notStarted).toBe(progress.total);
    });
});

describe('daysFromToday', () => {
    it('counts calendar days, not 24 hour blocks', () => {
        expect(daysFromToday(new Date(2026, 11, 22, 23, 59), now)).toBe(0);
        expect(daysFromToday(new Date(2026, 11, 23, 0, 1), now)).toBe(1);
        expect(daysFromToday(new Date(2026, 11, 27, 9, 0), now)).toBe(5);
    });
});

describe('last quiz score', () => {
    it('is null when no quiz was taken', () => {
        expect(getLastQuizScore([])).toBeNull();
    });

    it('takes the most recent result whatever the order', () => {
        const history = [
            { correctAnswersCount: 9, questionsCount: 10, timeReviewed: at(10), finishedAt: at(10) },
            { correctAnswersCount: 7, questionsCount: 10, timeReviewed: at(20), finishedAt: at(20) },
            { correctAnswersCount: 3, questionsCount: 10, timeReviewed: at(15), finishedAt: at(15) },
        ];
        expect(getLastQuizScore(history)).toEqual({ correct: 7, total: 10 });
    });

    it('skips a quiz left unfinished', () => {
        const unfinished = { correctAnswersCount: 1, questionsCount: 10, timeReviewed: at(21), finishedAt: null };
        const finished = { correctAnswersCount: 8, questionsCount: 10, timeReviewed: at(12), finishedAt: at(12) };

        expect(getLastQuizScore([unfinished, finished])).toEqual({ correct: 8, total: 10 });
        expect(getLastQuizScore([unfinished])).toBeNull();
    });
});
