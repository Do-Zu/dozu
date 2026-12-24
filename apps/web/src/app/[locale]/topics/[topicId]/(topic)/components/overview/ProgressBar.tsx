'use client';

import { useTranslations } from 'next-intl';
import { IFlashcardProgress, ILastQuizScore } from '../../utils/lessonToday.utils';

export interface IProgressBarProps {
    progress: IFlashcardProgress;
    lastQuiz: ILastQuizScore | null;
}

/** One thin bar over every card of the lesson, with the counts underneath. Replaces the Flashcard Stats blocks. */
export default function ProgressBar({ progress, lastQuiz }: IProgressBarProps) {
    const t = useTranslations('lessonOverview.progress');
    const { total, reviewed, due, notStarted } = progress;

    if (total === 0 && !lastQuiz) return null;

    const segments = [
        { key: 'reviewed', count: reviewed, className: 'bg-success', text: t('reviewed', { count: reviewed }) },
        { key: 'due', count: due, className: 'bg-warning', text: t('due', { count: due }) },
        {
            key: 'notStarted',
            count: notStarted,
            className: 'bg-muted-foreground/30',
            text: t('notStarted', { count: notStarted }),
        },
    ].filter((segment) => segment.count > 0);

    return (
        <section className="px-0.5 pt-4" aria-label={t('label')}>
            {total > 0 && (
                <div className="flex h-2 gap-[3px] overflow-hidden rounded-sm" aria-hidden>
                    {segments.map((segment) => (
                        <span key={segment.key} className={segment.className} style={{ flex: segment.count }} />
                    ))}
                </div>
            )}
            <div className="flex flex-wrap gap-x-[18px] gap-y-1 pt-2 text-sm-compact text-muted-foreground">
                {segments.map((segment) => (
                    <span key={segment.key}>{segment.text}</span>
                ))}
                <span className="flex-1" />
                {lastQuiz && <span>{t('lastQuiz', { correct: lastQuiz.correct, total: lastQuiz.total })}</span>}
            </div>
        </section>
    );
}
