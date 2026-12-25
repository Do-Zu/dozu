import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';

import en from '../../../../../../../../../../messages/en/quiz.json';
import vi from '../../../../../../../../../../messages/vi/quiz.json';
import { historyRowText } from '../quizHistory.utils';
import { IQuizHistoryRow } from '../quizPlay.types';

const translator = (locale: 'en' | 'vi') =>
    createTranslator({ locale, messages: locale === 'en' ? en : vi, namespace: 'quiz.play' }) as (
        key: string,
        values?: Record<string, string | number>,
    ) => string;

// Local times, so that "today" does not depend on the zone the test runs in.
const now = new Date(2026, 11, 25, 18, 0);
const at = (year: number, month: number, day: number, hour: number, minute: number) =>
    new Date(year, month, day, hour, minute).toISOString();

const row = (patch: Partial<IQuizHistoryRow> = {}): IQuizHistoryRow => ({
    quizResultId: 1,
    quizId: 2,
    name: 'My old quiz',
    type: 'smart',
    correctAnswersCount: 7,
    questionsCount: 10,
    answeredCount: 10,
    timeReviewed: at(2026, 11, 25, 14, 20),
    finishedAt: at(2026, 11, 25, 14, 20),
    ...patch,
});

describe('a history row', () => {
    it('shows the type, when and the score', () => {
        expect(historyRowText(row(), translator('en'), now, 'en')).toEqual({
            label: 'Smart mix',
            when: 'Today, 14:20',
            score: '7 of 10',
            unfinished: false,
        });
        expect(historyRowText(row(), translator('vi'), now, 'vi')).toMatchObject({
            label: 'Trộn thông minh',
            when: 'Hôm nay, 14:20',
            score: '7/10',
        });
    });

    it('says how far an unfinished quiz got instead of a score', () => {
        const unfinished = row({ type: 'weak', finishedAt: null, answeredCount: 3, correctAnswersCount: 2 });

        expect(historyRowText(unfinished, translator('en'), now, 'en')).toMatchObject({
            label: 'Weak',
            score: '3 of 10 answered',
            unfinished: true,
        });
        expect(historyRowText(unfinished, translator('vi'), now, 'vi').score).toBe('Đã trả lời 3/10');
    });

    it('shows the saved name of a quiz made before types were stored', () => {
        expect(historyRowText(row({ type: null }), translator('en'), now, 'en').label).toBe('My old quiz');
    });

    it('calls a quiz of due questions that', () => {
        expect(historyRowText(row({ type: 'due' }), translator('en'), now, 'en').label).toBe('Due questions');
    });

    it('names yesterday, then the date, with the year only for another year', () => {
        const when = (timeReviewed: string) => historyRowText(row({ timeReviewed }), translator('en'), now, 'en').when;

        expect(when(at(2026, 11, 24, 20, 41))).toBe('Yesterday, 20:41');
        expect(when(at(2026, 11, 23, 8, 12))).toBe('Dec 23, 08:12');
        expect(when(at(2025, 11, 23, 0, 5))).toBe('Dec 23, 2025, 00:05');
    });
});
