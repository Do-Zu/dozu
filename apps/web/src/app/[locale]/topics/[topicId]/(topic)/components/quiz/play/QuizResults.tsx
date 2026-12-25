import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronUp, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import QuizResultItem from './QuizResultItem';
import type { IQuizResult } from './quizResult.utils';
import type { IQueueCounts } from './saveQueue.store';

interface IProps {
    result: IQuizResult;
    practice?: boolean;
    /** When a past quiz was taken. */
    when?: string;
    /** The saving of this quiz's answers. */
    saves?: IQueueCounts;
    onRetrySave?: () => void;
    /** Left out for a past quiz. */
    onRetryWrong?: () => void;
    onAnother?: () => void;
    mayFocus?: () => boolean;
}

export default function QuizResults(props: IProps) {
    const { result, practice, when, saves, onRetrySave, onRetryWrong, onAnother, mayFocus } = props;
    const t = useTranslations('quiz.play.results');
    const [showAll, setShowAll] = useState(false);
    const headingRef = useRef<HTMLHeadingElement>(null);

    useEffect(() => {
        // The last Next button has gone.
        if (mayFocus?.() && document.activeElement === document.body) headingRef.current?.focus();
    }, [mayFocus]);

    const missed = result.items.filter((item) => !item.correct);
    const unfinished = result.answered < result.total;
    const canRetry = !!onRetryWrong && missed.length > 0;
    const shown = showAll ? result.items : missed;

    return (
        <div className="flex flex-col gap-6 pt-8">
            <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-col gap-1">
                    <h2
                        ref={headingRef}
                        tabIndex={-1}
                        className="text-[28px] font-semibold leading-tight focus:outline-none"
                    >
                        {unfinished
                            ? t('answered', { answered: result.answered, total: result.total })
                            : t('score', { correct: result.correct, total: result.total })}
                    </h2>
                    {(when || unfinished) && (
                        <p className="text-sm text-muted-foreground">
                            {[when, unfinished && t('answeredRight', { count: result.correct })]
                                .filter(Boolean)
                                .join(' · ')}
                        </p>
                    )}
                    {practice && <p className="text-sm text-muted-foreground">{t('practice')}</p>}
                </div>
                <span className="flex-1" />
                {onAnother && (
                    <Button variant={canRetry ? 'outline' : 'default'} className="h-11 px-[18px]" onClick={onAnother}>
                        {t('another')}
                    </Button>
                )}
                {canRetry && (
                    <Button className="h-11 px-[22px]" onClick={onRetryWrong}>
                        {t('retryWrong', { count: missed.length })}
                    </Button>
                )}
            </div>

            {saves?.retrying && saves.unsaved > 0 && (
                <div
                    role="alert"
                    className="flex flex-wrap items-center gap-3 rounded-lg bg-warning-soft px-4 py-2 text-sm text-warning-soft-foreground"
                >
                    <TriangleAlert aria-hidden className="size-4 shrink-0" />
                    <span className="flex-1">{t('unsaved', { count: saves.unsaved })}</span>
                    <Button variant="outline" className="h-11 text-foreground" onClick={onRetrySave}>
                        {t('retrySave')}
                    </Button>
                </div>
            )}
            {!!saves?.failed && (
                <p role="alert" className="flex items-center gap-2 text-sm text-destructive-text">
                    <TriangleAlert aria-hidden className="size-4 shrink-0" />
                    {t('failed', { count: saves.failed })}
                </p>
            )}

            <div>
                <ul>
                    {shown.map((item) => (
                        <QuizResultItem key={item.question.questionId} item={item} />
                    ))}
                </ul>
                {result.items.length > missed.length && (
                    <div className="border-t pt-2">
                        <Button
                            variant="ghost"
                            aria-expanded={showAll}
                            className="-ml-3 h-11 px-3 text-muted-foreground"
                            onClick={() => setShowAll((value) => !value)}
                        >
                            {showAll ? t('showMissed') : t('showAll', { count: result.items.length })}
                            {showAll ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
                        </Button>
                    </div>
                )}
            </div>
        </div>
    );
}
