'use client';

import { Check, Layers, ListChecks, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { daysFromToday, ILessonToday, ITodayTask, TodayTaskKind } from '../../utils/lessonToday.utils';

export interface ITodayPanelProps {
    today: ILessonToday;
    now: Date;
    onStart: (kind: TodayTaskKind) => void;
    onGenerateFlashcards: () => void;
    onTakeQuiz: () => void;
}

const TASK_ICONS: Record<TodayTaskKind, typeof Layers> = {
    flashcardReview: Layers,
    quizDue: ListChecks,
    newCards: Plus,
};

/** Small status label. Colour carries the status, the text says it too. */
function Tag({ tone, children }: { tone: 'warning' | 'danger' | 'success' | 'muted'; children: React.ReactNode }) {
    return (
        <span
            className={cn(
                'whitespace-nowrap rounded-lg px-2.5 py-0.5 text-xs font-medium',
                tone === 'warning' && 'bg-warning-soft text-warning-soft-foreground',
                tone === 'danger' && 'bg-destructive-soft text-destructive-soft-foreground',
                tone === 'success' && 'bg-success-soft text-success-soft-foreground',
                tone === 'muted' && 'bg-muted text-muted-foreground',
            )}
        >
            {children}
        </span>
    );
}

function IconChip({ kind, tone }: { kind: TodayTaskKind; tone: 'warning' | 'success' | 'muted' }) {
    const Icon = tone === 'success' ? Check : TASK_ICONS[kind];
    return (
        <span
            aria-hidden
            className={cn(
                'flex size-[34px] shrink-0 items-center justify-center rounded-full',
                tone === 'warning' && 'bg-warning-soft text-warning-soft-foreground',
                tone === 'success' && 'bg-success-soft text-success-soft-foreground',
                tone === 'muted' && 'bg-muted text-muted-foreground',
            )}
        >
            <Icon className="size-4" />
        </span>
    );
}

function StartButton({ highlighted, onClick, label }: { highlighted: boolean; onClick: () => void; label: string }) {
    // Start buttons in task rows have 16px corners (rounded-2xl) everywhere; other buttons keep 8px (rounded-lg).
    return (
        <Button
            type="button"
            variant={highlighted ? 'default' : 'outline'}
            className="h-11 rounded-2xl px-5"
            onClick={onClick}
        >
            {label}
        </Button>
    );
}

function Row({ children }: { children: React.ReactNode }) {
    return <div className="flex flex-wrap items-center gap-3 border-t py-2.5">{children}</div>;
}

export default function TodayPanel({ today, now, onStart, onGenerateFlashcards, onTakeQuiz }: ITodayPanelProps) {
    const t = useTranslations('lessonOverview.today');
    const locale = useLocale();

    if (today.state === 'empty') {
        return (
            <section className="rounded-xl border p-5" aria-labelledby="today-title">
                <h2 id="today-title" className="text-lg font-semibold">
                    {t('empty.title')}
                </h2>
                <p className="text-sm text-muted-foreground">{t('empty.description')}</p>
                <div className="flex flex-wrap gap-2.5 pt-4">
                    <Button type="button" className="h-11 rounded-lg px-5" onClick={onGenerateFlashcards}>
                        {t('empty.generateFlashcards')}
                    </Button>
                    <Button type="button" variant="outline" className="h-11 rounded-lg px-5" onClick={onTakeQuiz}>
                        {t('empty.takeQuiz')}
                    </Button>
                </div>
            </section>
        );
    }

    const taskLabel = (task: ITodayTask): string => {
        if (task.kind === 'flashcardReview') return t('tasks.reviewFlashcards', { count: task.count });
        if (task.kind === 'quizDue') return t('tasks.answerQuiz', { count: task.count });
        return t('tasks.learnNew', { count: task.count });
    };
    const finishedLabel = (task: ITodayTask): string =>
        task.kind === 'quizDue' ? t('tasks.quizDone') : t('tasks.flashcardsDone');

    // Only the first unfinished required task gets the highlighted Start. Optional work never does.
    const firstUnfinishedRequired = today.tasks.find((task) => !task.optional && !task.finished)?.kind;

    const nextReviewText = (): string | null => {
        if (!today.nextDue) return null;
        const days = daysFromToday(today.nextDue, now);
        const when =
            days <= 0
                ? t('whenToday')
                : days === 1
                  ? t('whenTomorrow')
                  : t('whenDate', {
                        date: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(today.nextDue),
                    });
        return t('nextReview', { when });
    };

    const isTodo = today.state === 'todo';
    const isDone = today.state === 'done';
    // In the "caught up" states only the optional row can still have something to start.
    const visibleTasks = today.tasks.filter((task) => {
        if (task.optional) return !task.finished;
        return isTodo || isDone; // "Nothing due" lists no finished rows: nothing was reviewed today
    });

    return (
        <section className="rounded-xl border px-5 py-4" aria-labelledby="today-title">
            <div className="flex items-center gap-3 pb-2.5">
                {!isTodo && (
                    <span
                        aria-hidden
                        className={cn(
                            'flex size-10 shrink-0 items-center justify-center rounded-full',
                            isDone ? 'bg-success-soft text-success-soft-foreground' : 'bg-muted text-muted-foreground',
                        )}
                    >
                        <Check className="size-5" strokeWidth={2.5} />
                    </span>
                )}
                <div className="flex flex-wrap items-center gap-x-2.5">
                    <h2 id="today-title" className="text-lg font-semibold">
                        {isTodo ? t('title') : isDone ? t('allCaughtUp') : t('nothingDue')}
                    </h2>
                    {isTodo && <Tag tone="warning">{t('toDo', { count: today.todoCount })}</Tag>}
                    {!isTodo && nextReviewText() && (
                        <p className="basis-full text-[13px] text-muted-foreground">{nextReviewText()}</p>
                    )}
                </div>
            </div>

            {visibleTasks.map((task) => {
                const showAsDone = task.finished && !task.optional;
                if (showAsDone) {
                    return (
                        <Row key={task.kind}>
                            <IconChip kind={task.kind} tone="success" />
                            <span className="text-[15px] font-medium">{finishedLabel(task)}</span>
                            <span className="flex-1" />
                            <Tag tone="success">{t('done')}</Tag>
                        </Row>
                    );
                }
                return (
                    <Row key={task.kind}>
                        <IconChip kind={task.kind} tone={task.optional ? 'muted' : 'warning'} />
                        <span className={cn('text-[15px]', task.optional ? 'text-muted-foreground' : 'font-medium')}>
                            {taskLabel(task)}
                        </span>
                        {task.overdue > 0 && <Tag tone="danger">{t('overdue', { count: task.overdue })}</Tag>}
                        {task.optional && <Tag tone="muted">{t('optional')}</Tag>}
                        <span className="flex-1" />
                        <StartButton
                            highlighted={task.kind === firstUnfinishedRequired}
                            onClick={() => onStart(task.kind)}
                            label={t('start')}
                        />
                    </Row>
                );
            })}

            {isTodo && today.laterToday > 0 && (
                <p className="pt-1.5 text-[13px] text-muted-foreground">
                    {t('laterToday', { count: today.laterToday })}
                </p>
            )}
        </section>
    );
}
