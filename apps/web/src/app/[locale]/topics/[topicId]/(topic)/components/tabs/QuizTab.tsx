'use client';

import { LayoutGrid, History as HistoryIcon, Edit as EditIcon, HeartPulse } from 'lucide-react';
import { Tabs } from '@/components/ui/tabs';
import { useTranslations } from 'next-intl';
import { FitTabsList, FitTabTrigger } from '../ui/FitTabs';
import { useMemo, useEffect } from 'react';

import { QuizWorkspaceProvider, useQuizWorkspace } from '../quiz/context/QuizWorkspaceContext';
import { QuizMode } from '../../hooks/useQuizWorkspace';

import QuizGenerateTab from '../quiz/quiz-generate/QuizGenerateTab';
import QuizHistoryTab from '../quiz/quiz-history/QuizHistoryTab';
import QuizEditTab from '../quiz/quiz-edit/QuizEditTab';

import QuizDoingPanel from '../quiz/quiz-generate/quiz-doing/QuizDoingPanel';
import QuizHealthyTab from '@/app/[locale]/topics/[topicId]/(topic)/components/quiz/quiz-healthy/QuizHealthyTab';

function QuizTabContent() {
    const canGenerateByAI = true;

    const availableQuizTabs: QuizMode[] = useMemo(() => ['generate', 'history', 'edit', 'healthy'], []);

    const { quizMode, setQuizMode, doingMode } = useQuizWorkspace();
    const t = useTranslations('topic.workspace.quizTabs');

    useEffect(() => {
        if (!availableQuizTabs.includes(quizMode)) {
            setQuizMode(availableQuizTabs[0]);
        }
    }, [availableQuizTabs, quizMode]);

    if (doingMode) {
        return (
            <div className="relative w-full h-full flex flex-col px-4">
                <QuizDoingPanel />
            </div>
        );
    }

    const handleModeChange = (value: string) => {
        setQuizMode(value as QuizMode);
    };

    return (
        <div className="relative w-full h-full flex flex-col min-h-0">
            {/* TABS */}
            <Tabs
                value={quizMode}
                onValueChange={handleModeChange}
                className="mb-4 flex w-full justify-center [container-type:inline-size]"
            >
                <FitTabsList className="w-full rounded-2xl p-1 [@container(min-width:760px)]:w-[70%]">
                    {availableQuizTabs.includes('generate') && (
                        <FitTabTrigger
                            value="generate"
                            label={t('generate')}
                            icon={<LayoutGrid className="size-4" />}
                            active={quizMode === 'generate'}
                        />
                    )}

                    {availableQuizTabs.includes('history') && (
                        <FitTabTrigger
                            value="history"
                            label={t('history')}
                            icon={<HistoryIcon className="size-4" />}
                            active={quizMode === 'history'}
                        />
                    )}

                    {availableQuizTabs.includes('edit') && (
                        <FitTabTrigger
                            value="edit"
                            label={t('edit')}
                            icon={<EditIcon className="size-4" />}
                            active={quizMode === 'edit'}
                        />
                    )}

                    {availableQuizTabs.includes('healthy') && (
                        <FitTabTrigger
                            value="healthy"
                            label={t('healthy')}
                            icon={<HeartPulse className="size-4" />}
                            active={quizMode === 'healthy'}
                        />
                    )}
                </FitTabsList>
            </Tabs>

            {/* CONTENT */}
            <div className="flex-1 min-h-0 px-6 pb-4">
                {quizMode === 'generate' && <QuizGenerateTab canGenerateByAI={canGenerateByAI} />}
                {quizMode === 'history' && <QuizHistoryTab />}
                {quizMode === 'edit' && availableQuizTabs.includes('edit') && <QuizEditTab />}
                {quizMode === 'healthy' && <QuizHealthyTab />}
            </div>
        </div>
    );
}

export default function QuizTab() {
    return (
        <QuizWorkspaceProvider>
            <div className="h-full">
                <QuizTabContent />
            </div>
        </QuizWorkspaceProvider>
    );
}
