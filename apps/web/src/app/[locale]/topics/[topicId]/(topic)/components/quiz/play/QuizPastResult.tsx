import { useCallback } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { historyWhen } from './quizHistory.utils';
import QuizMessage from './QuizMessage';
import { quizPlayApi } from './quizPlay.service';
import { IQuizHistoryRow } from './quizPlay.types';
import QuizProgressLine from './QuizProgressLine';
import QuizResults from './QuizResults';
import { IQuizResult, mapResultDetail } from './quizResult.utils';
import type { PieceState } from './quizSession.store';
import { QuizLoad, useQuizLoad } from './useQuizLoad';

/** The answered questions first; the rest of an unfinished quiz stays grey. */
const piecesOf = ({ items, total }: IQuizResult): PieceState[] => [
    ...items.map((item): PieceState => (item.correct ? 'right' : 'wrong')),
    ...Array<PieceState>(Math.max(total - items.length, 0)).fill('todo'),
];

interface IViewProps {
    result: QuizLoad<IQuizResult>;
    onRetry: () => void;
}

export function QuizPastResultView({ result, onRetry }: IViewProps) {
    const t = useTranslations('quiz.play');
    const locale = useLocale();

    if (result.status === 'loading') {
        return (
            <div role="status" className="flex justify-center py-12">
                <Loader2 aria-hidden className="size-5 animate-spin text-muted-foreground motion-reduce:animate-none" />
                <span className="sr-only">{t('history.loading')}</span>
            </div>
        );
    }
    if (result.status === 'error') {
        return (
            <QuizMessage title={t('history.resultError')}>
                <Button variant="outline" className="h-11 px-[18px]" onClick={onRetry}>
                    {t('load.retry')}
                </Button>
            </QuizMessage>
        );
    }

    const { data } = result;
    return (
        <>
            <QuizProgressLine pieces={piecesOf(data)} />
            <QuizResults
                result={data}
                when={data.reviewedAt ? historyWhen(data.reviewedAt, t, new Date(), locale) : undefined}
            />
        </>
    );
}

export default function QuizPastResult({ row }: { row: IQuizHistoryRow }) {
    const load = useCallback(
        async () => mapResultDetail(await quizPlayApi.resultDetail(row.quizResultId)),
        [row.quizResultId],
    );
    const { state, retry } = useQuizLoad(load);

    return <QuizPastResultView result={state} onRetry={retry} />;
}
