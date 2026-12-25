'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useTopicWorkspace } from '../../../context/TopicWorkspaceContext';
import { QuizWorkspaceProvider } from '../context/QuizWorkspaceContext';
import QuizEditTab from '../quiz-edit/QuizEditTab';
import QuizHealthyTab from '../quiz-healthy/QuizHealthyTab';
import QuizHistory from './QuizHistory';
import QuizPastResult from './QuizPastResult';
import { quizPlayApi, quizSaveQueue } from './quizPlay.service';
import { IQuizHistoryRow } from './quizPlay.types';
import QuizScreen from './QuizScreen';
import { createQuizSession, QuizSessionState } from './quizSession.store';
import QuizSubPage from './QuizSubPage';
import { useQuizKeys } from './useQuizKeys';

type View = { name: 'quiz' | 'history' | 'edit' | 'health' } | { name: 'pastResult'; row: IQuizHistoryRow };

/** What a server would draw: it cannot know the length remembered on the device. */
const SERVER_STATE: QuizSessionState = { type: 'smart', length: 10, phase: 'loading' };
const serverState = () => SERVER_STATE;

/** The quiz of a lesson: it opens on question 1, and everything else opens in its place. */
export default function LessonQuiz() {
    const t = useTranslations('quiz.play');
    const { topicId, pendingQuizStart, setPendingQuizStart } = useTopicWorkspace();
    const [session] = useState(() => createQuizSession({ topicId, api: quizPlayApi, queue: quizSaveQueue }));
    const state = useSyncExternalStore(session.subscribe, session.getSnapshot, serverState);
    const saves = useSyncExternalStore(quizSaveQueue.subscribe, quizSaveQueue.getSnapshot, quizSaveQueue.getSnapshot);
    const [view, setView] = useState<View>({ name: 'quiz' });
    const rootRef = useRef<HTMLDivElement>(null);
    const mayFocus = useQuizKeys(session, rootRef);

    useEffect(() => {
        void session.start();
        return () => session.dispose();
    }, [session]);

    // After the effect above, so that it replaces that start. Both run again in StrictMode, in the same order.
    useEffect(() => {
        if (pendingQuizStart !== 'due') return;
        setPendingQuizStart(null);
        setView({ name: 'quiz' });
        void session.start({ type: 'due' });
    }, [pendingQuizStart, setPendingQuizStart, session]);

    /** Leaving the quiz hands an answer still held back to the save queue. */
    const open = (next: Exclude<View, { name: 'quiz' }>) => {
        session.dispose();
        setView(next);
    };
    const backToQuiz = () => {
        setView({ name: 'quiz' });
        void session.another();
    };
    const openPage = (name: 'history' | 'edit' | 'health') => open({ name });

    return (
        <QuizWorkspaceProvider onQuestionsSaved={backToQuiz}>
            <div
                ref={rootRef}
                data-quiz-root
                tabIndex={-1}
                className={cn(
                    'flex w-full flex-col focus:outline-none',
                    view.name === 'edit' ? 'h-full' : 'min-h-full',
                )}
            >
                {view.name === 'edit' ? (
                    <QuizSubPage title={t('menu.edit')} backLabel={t('history.backToQuiz')} onBack={backToQuiz}>
                        {/* The container keeps the editor's wide toolbar from stretching the page. */}
                        <div className="h-full pt-3 [container-type:inline-size]">
                            <QuizEditTab />
                        </div>
                    </QuizSubPage>
                ) : (
                    <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col pb-8 [container-type:inline-size]">
                        {view.name === 'quiz' && (
                            <QuizScreen
                                topicId={topicId}
                                state={state}
                                session={session}
                                length={state === SERVER_STATE ? null : state.length}
                                saves={saves}
                                onRetrySave={quizSaveQueue.retryNow}
                                onOpen={openPage}
                                mayFocus={mayFocus}
                            />
                        )}
                        {view.name === 'history' && (
                            <QuizSubPage
                                title={t('history.title')}
                                backLabel={t('history.backToQuiz')}
                                onBack={backToQuiz}
                            >
                                <QuizHistory topicId={topicId} onOpen={(row) => setView({ name: 'pastResult', row })} />
                            </QuizSubPage>
                        )}
                        {view.name === 'pastResult' && (
                            <QuizSubPage
                                title={view.row.type ? t(`types.${view.row.type}`) : view.row.name}
                                backLabel={t('history.backToHistory')}
                                onBack={() => setView({ name: 'history' })}
                            >
                                <QuizPastResult row={view.row} />
                            </QuizSubPage>
                        )}
                        {view.name === 'health' && (
                            <QuizSubPage
                                title={t('menu.health')}
                                hideTitle
                                backLabel={t('history.backToQuiz')}
                                onBack={backToQuiz}
                            >
                                <div className="pt-4">
                                    <QuizHealthyTab />
                                </div>
                            </QuizSubPage>
                        )}
                    </div>
                )}
            </div>
        </QuizWorkspaceProvider>
    );
}
