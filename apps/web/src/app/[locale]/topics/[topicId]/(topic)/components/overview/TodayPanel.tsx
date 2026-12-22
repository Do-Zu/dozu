'use client';

import { Check, ChevronDown, ChevronUp, Layers, ListChecks, Plus } from 'lucide-react';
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
    /** Given while a conversation is open: the panel can be folded back to one line. */
    onCollapse?: () => void;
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
    // Every button on the Overview has 16px corners (rounded-2xl).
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

/** The one task with the highlighted Start: the first unfinished required one. Optional work never is. */
const firstUnfinishedRequired = (today: ILessonToday): ITodayTask | undefined =>
    today.tasks.find((task) => !task.optional && !task.finished);

function useTaskLabel() {
    const t = useTranslations('lessonOverview.today');
    return (task: ITodayTask): string => {
        if (task.kind === 'flashcardReview') return t('tasks.reviewFlashcards', { count: task.count });
        if (task.kind === 'quizDue') return t('tasks.answerQuiz', { count: task.count });
        return t('tasks.learnNew', { count: task.count });
    };
}

/** Today on one line, so that a conversation has the room. */
export function TodayStrip({
    today,
    onStart,
    onExpand,
}: {
    today: ILessonToday;
    onStart: (kind: TodayTaskKind) => void;
    onExpand: () => void;
}) {
    const t = useTranslations('lessonOverview.today');
    const taskLabel = useTaskLabel();
    const next = firstUnfinishedRequired(today);
    const summary = {
        todo: () => t('toDo', { count: today.todoCount }),
        done: () => t('allCaughtUp'),
        idle: () => t('nothingDue'),
        empty: () => t('empty.title'),
    }[today.state]();

    return (
        <section className="flex flex-wrap items-center gap-3 rounded-xl border px-4 py-2.5 text-sm">
            <span
                aria-hidden
                className={cn(
                    'size-2.5 shrink-0 rounded-full',
                    today.state === 'todo' && 'bg-warning',
                    today.state === 'done' && 'bg-success',
                    (today.state === 'idle' || today.state === 'empty') && 'bg-muted-foreground/40',
                )}
            />
            <h2 className="font-semibold">{t('collapsed', { summary })}</h2>
            {next && <span className="text-muted-foreground">{taskLabel(next)}</span>}
            <span className="flex-1" />
            {next && <StartButton highlighted onClick={() => onStart(next.kind)} label={t('start')} />}
            <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11 shrink-0 rounded-2xl text-muted-foreground"
                aria-expanded={false}
                onClick={onExpand}
            >
                <ChevronDown className="size-4" />
                <span className="sr-only">{t('expand')}</span>
            </Button>
        </section>
    );
}

export default function TodayPanel({
    today,
    now,
    onStart,
    onGenerateFlashcards,
    onTakeQuiz,
    onCollapse,
}: ITodayPanelProps) {
    const t = useTranslations('lessonOverview.today');
    const locale = useLocale();
    const taskLabel = useTaskLabel();

    const collapseButton = onCollapse && (
        <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ml-auto size-11 shrink-0 rounded-2xl text-muted-foreground"
            aria-expanded
            onClick={onCollapse}
        >
            <ChevronUp className="size-4" />
            <span className="sr-only">{t('collapse')}</span>
        </Button>
    );

    if (today.state === 'empty') {
        return (
            <section className="rounded-xl border p-5" aria-labelledby="today-title">
                <div className="flex items-center gap-3">
                    <h2 id="today-title" className="text-lg font-semibold">
                        {t('empty.title')}
                    </h2>
                    {collapseButton}
                </div>
                <p className="text-sm text-muted-foreground">{t('empty.description')}</p>
                <div className="flex flex-wrap gap-2.5 pt-4">
                    <Button type="button" className="h-11 rounded-2xl px-5" onClick={onGenerateFlashcards}>
                        {t('empty.generateFlashcards')}
                    </Button>
                    <Button type="button" variant="outline" className="h-11 rounded-2xl px-5" onClick={onTakeQuiz}>
                        {t('empty.takeQuiz')}
                    </Button>
                </div>
            </section>
        );
    }

    const finishedLabel = (task: ITodayTask): string =>
        task.kind === 'quizDue' ? t('tasks.quizDone') : t('tasks.flashcardsDone');

    const highlighted = firstUnfinishedRequired(today)?.kind;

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
                {collapseButton}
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
                            highlighted={task.kind === highlighted}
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
