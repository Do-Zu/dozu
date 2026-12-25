import { useCallback } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { historyRowText } from './quizHistory.utils';
import QuizMessage from './QuizMessage';
import { quizPlayApi, quizSaveQueue } from './quizPlay.service';
import { IQuizHistoryRow } from './quizPlay.types';
import { QuizLoad, useQuizLoad } from './useQuizLoad';

const SAVE_WAIT_MS = 2000;

interface IViewProps {
    history: QuizLoad<IQuizHistoryRow[]>;
    onRetry: () => void;
    onOpen: (row: IQuizHistoryRow) => void;
}

export function QuizHistoryView({ history, onRetry, onOpen }: IViewProps) {
    const t = useTranslations('quiz.play');
    const locale = useLocale();

    if (history.status === 'loading') {
        return (
            <div role="status" className="flex justify-center py-12">
                <Loader2 aria-hidden className="size-5 animate-spin text-muted-foreground motion-reduce:animate-none" />
                <span className="sr-only">{t('history.loading')}</span>
            </div>
        );
    }
    if (history.status === 'error') {
        return (
            <QuizMessage title={t('history.error')}>
                <Button variant="outline" className="h-11 px-[18px]" onClick={onRetry}>
                    {t('load.retry')}
                </Button>
            </QuizMessage>
        );
    }
    if (!history.data.length) {
        return <p className="py-12 text-center text-sm text-muted-foreground">{t('history.empty')}</p>;
    }

    const now = new Date();
    return (
        <ul>
            {history.data.map((row) => {
                const text = historyRowText(row, t, now, locale);
                return (
                    <li key={row.quizResultId} className="border-b">
                        <button
                            type="button"
                            onClick={() => onOpen(row)}
                            className="flex min-h-[60px] w-full items-center gap-3 py-2 text-left text-md hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                        >
                            <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5">
                                <span className="break-words font-medium">{text.label}</span>
                                <span className="text-sm text-muted-foreground">{text.when}</span>
                            </span>
                            <span
                                className={
                                    text.unfinished
                                        ? 'whitespace-nowrap text-sm text-muted-foreground'
                                        : 'whitespace-nowrap font-semibold'
                                }
                            >
                                {text.score}
                            </span>
                        </button>
                    </li>
                );
            })}
        </ul>
    );
}

export default function QuizHistory({ topicId, onOpen }: { topicId: number; onOpen: IViewProps['onOpen'] }) {
    const load = useCallback(async () => {
        // Without this wait, the quiz just left could be missing its last answer.
        await quizSaveQueue.whenIdle(SAVE_WAIT_MS);
        return quizPlayApi.history(topicId);
    }, [topicId]);
    const { state, retry } = useQuizLoad(load);

    return <QuizHistoryView history={state} onRetry={retry} onOpen={onOpen} />;
}
