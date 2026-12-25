import { daysFromToday } from '../../../utils/lessonToday.utils';
import { IQuizHistoryRow } from './quizPlay.types';

/** The wording of a history row. `t` reads `quiz.play`. */

type Translate = (key: string, values?: Record<string, string | number>) => string;

export interface IHistoryRowText {
    label: string;
    when: string;
    /** The score, or how far an unfinished quiz got. */
    score: string;
    unfinished: boolean;
}

export function historyWhen(iso: string, t: Translate, now: Date, locale: string): string {
    const date = new Date(iso);
    const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
    const days = daysFromToday(date, now);
    if (days === 0) return t('history.today', { time });
    if (days === -1) return t('history.yesterday', { time });

    const year = date.getFullYear() === now.getFullYear() ? undefined : 'numeric';
    const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year }).format(date);
    return t('history.date', { date: day, time });
}

export function historyRowText(row: IQuizHistoryRow, t: Translate, now: Date, locale: string): IHistoryRowText {
    const unfinished = row.finishedAt === null;
    return {
        label: row.type ? t(`types.${row.type}`) : row.name,
        when: historyWhen(row.timeReviewed, t, now, locale),
        score: unfinished
            ? t('history.answered', { answered: row.answeredCount, total: row.questionsCount })
            : t('history.score', { correct: row.correctAnswersCount, total: row.questionsCount }),
        unfinished,
    };
}
