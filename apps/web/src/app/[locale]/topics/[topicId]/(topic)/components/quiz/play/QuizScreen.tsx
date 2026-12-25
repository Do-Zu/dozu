import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import QuizCaughtUp from './QuizCaughtUp';
import QuizHeader, { QuizPage } from './QuizHeader';
import QuizMessage from './QuizMessage';
import QuizNoQuestions from './QuizNoQuestions';
import QuizProgressLine from './QuizProgressLine';
import QuizQuestion from './QuizQuestion';
import QuizResults from './QuizResults';
import { QuizLength } from './quizPlay.types';
import type { QuizSession, QuizSessionState } from './quizSession.store';
import type { SaveQueueSnapshot } from './saveQueue.store';

interface IProps {
    topicId: number;
    state: QuizSessionState;
    session: QuizSession;
    /** Null while the length remembered on the device is not read yet. */
    length: QuizLength | null;
    saves: SaveQueueSnapshot;
    onRetrySave: () => void;
    onOpen: (page: QuizPage) => void;
    mayFocus: () => boolean;
}

function Body({ topicId, state, session, saves, onRetrySave, onOpen, mayFocus }: IProps) {
    const t = useTranslations('quiz.play.load');

    switch (state.phase) {
        case 'loading':
            return (
                <div role="status" className="flex justify-center py-[120px]">
                    <Loader2
                        aria-hidden
                        className="size-5 animate-spin text-muted-foreground motion-reduce:animate-none"
                    />
                    <span className="sr-only">{t('loading')}</span>
                </div>
            );
        case 'error':
            return (
                <QuizMessage title={t('error')}>
                    <Button variant="outline" className="h-11 px-[18px]" onClick={() => void session.retry()}>
                        {t('retry')}
                    </Button>
                </QuizMessage>
            );
        case 'empty':
            return (
                <QuizNoQuestions
                    topicId={topicId}
                    onCreated={() => void session.start()}
                    onWriteOwn={() => onOpen('edit')}
                />
            );
        case 'caughtUp':
            return (
                <QuizCaughtUp nextReview={state.nextReview} onPractice={() => void session.start({ type: 'all' })} />
            );
        case 'question':
            return <QuizQuestion state={state} session={session} mayFocus={mayFocus} />;
        case 'results':
            return (
                <QuizResults
                    // A practice run's results are new results, with "Show all" closed again.
                    key={state.quizKey}
                    result={state.result}
                    practice={state.practice}
                    saves={saves[state.quizKey]}
                    onRetrySave={onRetrySave}
                    onRetryWrong={session.retryWrong}
                    onAnother={() => void session.another()}
                    mayFocus={mayFocus}
                />
            );
    }
}

/** The line under the menus: a piece per question, a rule when there is nothing to answer, else its empty room. */
function Line({ state }: { state: QuizSessionState }) {
    if (state.phase === 'question') return <QuizProgressLine pieces={state.pieces} />;
    if (state.phase === 'results') {
        return <QuizProgressLine pieces={state.result.items.map((item) => (item.correct ? 'right' : 'wrong'))} />;
    }
    return <div aria-hidden className={state.phase === 'caughtUp' ? 'h-px bg-border' : 'h-1'} />;
}

/** The quiz itself: its one line and whatever it shows now. A lesson with no questions has no line. */
export default function QuizScreen(props: IProps) {
    const { topicId, state, session, length, onOpen } = props;

    return (
        <>
            {state.phase !== 'empty' && (
                <>
                    <QuizHeader
                        topicId={topicId}
                        type={state.type}
                        length={length}
                        progress={
                            state.phase === 'question' ? { current: state.position + 1, total: state.total } : undefined
                        }
                        onType={(type) => void session.start({ type })}
                        onLength={(next) => void session.setLength(next)}
                        onOpen={onOpen}
                    />
                    <Line state={state} />
                </>
            )}
            <Body {...props} />
        </>
    );
}
