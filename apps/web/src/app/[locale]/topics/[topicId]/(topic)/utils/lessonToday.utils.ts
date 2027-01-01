import { learnAheadLimit } from '../constants/anki.constant';

/**
 * Counting rules for the Overview "Today" panel and progress bar. Pure on purpose: the same rules decide what
 * the panel promises and what Start serves, so they are tested without rendering anything.
 */

/** The part of an `item_spaced_repetition_tracking` row the rules need. */
export interface ITrackingRow {
    itemId: number;
    type: string;
    status: string;
    nextReview: string;
    lastReviewed: string | null;
}

export interface ILessonTodayInput {
    now: Date;
    /** Ids of every flashcard in the lesson, tracked or not. A card with no row counts as new. */
    flashcardIds: number[];
    /** Tracking rows of type 'flashcard' for this learner and lesson. Rows of deleted cards are ignored. */
    flashcardRows: ITrackingRow[];
    /** Ids of every question in the lesson. */
    questionIds: number[];
    /** Tracking rows of type 'question' for this learner and lesson. */
    questionRows: ITrackingRow[];
    /**
     * What the flashcard study screen serves under the daily limits: the ids on its due list, and how many reviews
     * "maximum reviews per day" still allows today. Omitted, no limit holds anything back.
     */
    served?: { cardIds: number[]; reviewCardsLeft: number };
}

export type TodayState = 'empty' | 'todo' | 'done' | 'idle';
export type TodayTaskKind = 'flashcardReview' | 'quizDue' | 'newCards';

export interface ITodayTask {
    kind: TodayTaskKind;
    /** How many items Start will serve. */
    count: number;
    /** How many of `count` were due before today. Always 0 for newCards. */
    overdue: number;
    optional: boolean;
    /** Nothing left in this task. */
    finished: boolean;
}

export interface ILessonToday {
    state: TodayState;
    tasks: ITodayTask[];
    /** Required tasks that still have something to do. */
    todoCount: number;
    /** Reviewed cards and questions due later today, after the study screen's look-ahead, within the daily limit. */
    laterToday: number;
    /** Earliest review after now, or null when nothing is scheduled. */
    nextDue: Date | null;
    /** Whether any card or question was last reviewed today. Approximate: only the latest review is stored. */
    reviewedToday: boolean;
    hasFlashcards: boolean;
    hasQuestions: boolean;
}

export interface IFlashcardProgress {
    total: number;
    /** Reviewed and not due. */
    reviewed: number;
    /** Reviewed and due now. */
    due: number;
    /** Never reviewed. */
    notStarted: number;
}

export function startOfDay(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function startOfNextDay(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
}

/** The latest moment the study screen still serves: now plus the learn-ahead window. */
function studyCutoff(now: Date): Date {
    return new Date(now.getTime() + learnAheadLimit * 60 * 1000);
}

function isNewCard(row: ITrackingRow): boolean {
    return row.status === 'new';
}

/** True when this card is due for the flashcard study screen now, before any daily limit. */
function isDueNow(row: ITrackingRow, now: Date): boolean {
    return new Date(row.nextReview).getTime() <= studyCutoff(now).getTime();
}

/** Keeps the rows of items that still exist: a tracking row can outlive its card or question. */
function liveRows(rows: ITrackingRow[], ids: number[]): ITrackingRow[] {
    const idSet = new Set(ids);
    return rows.filter((row) => idSet.has(row.itemId));
}

export function getFlashcardProgress(
    input: Pick<ILessonTodayInput, 'now' | 'flashcardIds' | 'flashcardRows'>,
): IFlashcardProgress {
    const { now, flashcardIds } = input;
    const flashcardRows = liveRows(input.flashcardRows, flashcardIds);
    let reviewed = 0;
    let due = 0;
    let started = 0;
    for (const row of flashcardRows) {
        if (isNewCard(row)) continue;
        started++;
        if (isDueNow(row, now)) due++;
        else reviewed++;
    }
    const total = flashcardIds.length;
    return { total, reviewed, due, notStarted: total - started };
}

export function computeLessonToday(input: ILessonTodayInput): ILessonToday {
    const { now, questionIds, flashcardIds } = input;
    const today = startOfDay(now);
    const tomorrow = startOfNextDay(now);
    const flashcardTotal = flashcardIds.length;
    const flashcardRows = liveRows(input.flashcardRows, flashcardIds);
    const liveQuestionRows = liveRows(input.questionRows, questionIds);

    const servedIds = input.served && new Set(input.served.cardIds);
    const isServed = (row: ITrackingRow) => (servedIds ? servedIds.has(row.itemId) : isDueNow(row, now));

    let flashcardsDue = 0;
    let flashcardsOverdue = 0;
    let newServed = 0;
    let servedReviews = 0;
    const later: ITrackingRow[] = [];
    /** Cards the daily limit keeps back until tomorrow. */
    const heldBack = new Set<ITrackingRow>();
    for (const row of flashcardRows) {
        const next = new Date(row.nextReview);
        if (isServed(row)) {
            if (isNewCard(row)) {
                newServed++;
                continue;
            }
            flashcardsDue++;
            if (row.status === 'review') servedReviews++;
            if (next < today) flashcardsOverdue++;
        } else if (isDueNow(row, now)) {
            heldBack.add(row);
        } else if (!isNewCard(row) && next < tomorrow) {
            later.push(row);
        }
    }

    let laterToday = 0;
    let reviewRoom = (input.served?.reviewCardsLeft ?? Infinity) - servedReviews;
    for (const row of later.sort((a, b) => Date.parse(a.nextReview) - Date.parse(b.nextReview))) {
        if (row.status === 'review' && reviewRoom-- <= 0) heldBack.add(row);
        else laterToday++;
    }
    // Cards that have no row yet are new and are served as soon as the learning endpoint creates their row. With
    // the served list, that has already happened.
    if (!input.served) newServed += Math.max(0, flashcardTotal - flashcardRows.length);

    let questionsDue = 0;
    let questionsOverdue = 0;
    for (const row of liveQuestionRows) {
        const next = new Date(row.nextReview);
        if (next.getTime() <= now.getTime()) {
            questionsDue++;
            if (next < today) questionsOverdue++;
        } else if (next < tomorrow) {
            laterToday++;
        }
    }

    const hasFlashcards = flashcardTotal > 0;
    const hasQuestions = questionIds.length > 0;

    const reviewedRows = [...flashcardRows, ...liveQuestionRows];
    const reviewedToday = reviewedRows.some((row) => row.lastReviewed !== null && new Date(row.lastReviewed) >= today);

    let nextDue: Date | null = null;
    for (const row of reviewedRows) {
        if (isNewCard(row)) continue;
        const next = heldBack.has(row) ? tomorrow : new Date(row.nextReview);
        if (next.getTime() > now.getTime() && (nextDue === null || next < nextDue)) nextDue = next;
    }

    const tasks: ITodayTask[] = [];
    if (hasFlashcards) {
        tasks.push({
            kind: 'flashcardReview',
            count: flashcardsDue,
            overdue: flashcardsOverdue,
            optional: false,
            finished: flashcardsDue === 0,
        });
    }
    if (hasQuestions) {
        tasks.push({
            kind: 'quizDue',
            count: questionsDue,
            overdue: questionsOverdue,
            optional: false,
            finished: questionsDue === 0,
        });
    }
    if (hasFlashcards) {
        tasks.push({ kind: 'newCards', count: newServed, overdue: 0, optional: true, finished: newServed === 0 });
    }

    const todoCount = tasks.filter((task) => !task.optional && !task.finished).length;

    let state: TodayState;
    if (!hasFlashcards && !hasQuestions) state = 'empty';
    else if (todoCount > 0) state = 'todo';
    else if (reviewedToday) state = 'done';
    else state = 'idle';

    return { state, tasks, todoCount, laterToday, nextDue, reviewedToday, hasFlashcards, hasQuestions };
}

/** Whole calendar days from today to `date`: 0 today, 1 tomorrow. */
export function daysFromToday(date: Date, now: Date): number {
    const ms = startOfDay(date).getTime() - startOfDay(now).getTime();
    return Math.round(ms / (24 * 60 * 60 * 1000));
}

export interface ILastQuizScore {
    correct: number;
    total: number;
}

/** The most recent finished quiz of the lesson, or null when none was. */
export function getLastQuizScore(
    history: { correctAnswersCount: number; questionsCount: number; timeReviewed: string; finishedAt: string | null }[],
): ILastQuizScore | null {
    let latest: (typeof history)[number] | null = null;
    for (const item of history) {
        if (item.questionsCount <= 0 || item.finishedAt === null) continue;
        if (latest === null || new Date(item.timeReviewed) > new Date(latest.timeReviewed)) latest = item;
    }
    return latest && { correct: latest.correctAnswersCount, total: latest.questionsCount };
}
