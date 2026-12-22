'use client';

import { useState } from 'react';
import { SquarePen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTranslations } from 'next-intl';
import { IUpdatingTopic, UpdateTopicModal } from '@/app/[locale]/topics/components/modals/UpdateTopicModal';
import usePost from '@/hooks/usePost';
import topicService, { IUpdateTopicPayload } from '@/services/topic/topic.service';
import { IUpdateTopicResponse } from '@/app/[locale]/topics/types/topic.type';
import toastHelper from '@/utils/toast.helper';
import { useValidateTopic } from '@/app/[locale]/topics/hooks/useTopics';
import { useRequireTopic } from '../../context/useRequireTopic';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import { METHOD_LEARNING } from '@/utils/constants/method';
import useLessonToday from '../../hooks/useLessonToday';
import { TodayTaskKind } from '../../utils/lessonToday.utils';
import { Skeleton } from '@/components/ui/skeleton';
import TodayPanel, { TodayStrip } from './TodayPanel';
import ProgressBar from './ProgressBar';
import LessonChat from '../chat/LessonChat';
import { useLessonChat } from '../../context/LessonChatContext';

export default function TopicOverview() {
    const tCommon = useTranslations('common');
    const tTopic = useTranslations('topic');
    const tOverview = useTranslations('lessonOverview');
    const topicLabel = tTopic('topic');

    const { topic, setTopic } = useRequireTopic();
    const { setTab, setFlashcardTab, setPendingQuizStart } = useTopicWorkspace();
    const { state: lessonToday, reload: reloadLessonToday } = useLessonToday();

    // Once a conversation starts, Today folds to one line so that the chat has the room.
    const { state: chat } = useLessonChat();
    const inConversation = chat.messages.length > 0 || chat.pending !== null;
    const [isTodayExpanded, setIsTodayExpanded] = useState<boolean>(false);
    const isTodayCollapsed = inConversation && !isTodayExpanded;

    const validateTopic = useValidateTopic();
    const [isEditOpen, setIsEditOpen] = useState<boolean>(false);
    const [editingTopic, setEditingTopic] = useState<IUpdatingTopic>();

    const { loading: updateTopicLoading, execute: updateTopicAsync } = usePost<
        IUpdateTopicPayload,
        IUpdateTopicResponse
    >(topicService.updateTopic, 'PUT', {
        onError: toastHelper.showErrorMessage,
        onSuccess: (data) => {
            toastHelper.showSuccessMessage(tCommon('messages.updateSuccess', { name: topicLabel }));
            setIsEditOpen(false);
            const { name, description, imageUrl } = data;
            setTopic({ ...topic, name, description, imageUrl });
        },
    });

    function handleUpdateModalOpen() {
        setIsEditOpen(true);
        const { topicId, name, description, imageUrl } = topic;
        setEditingTopic({ topicId, name, description, imageUrl });
    }

    async function handleUpdateSubmit(topic: IUpdateTopicPayload) {
        if (validateTopic(topic)) {
            await updateTopicAsync(topic);
        }
    }

    // Start opens the tab that owns the session and begins it there: the flashcard learning view starts on mount,
    // and the Quiz tab picks up the pending-start intent.
    function handleStart(kind: TodayTaskKind) {
        if (kind === 'quizDue') {
            setPendingQuizStart('due');
            setTab(METHOD_LEARNING.QUIZ);
            return;
        }
        setFlashcardTab('learning');
        setTab(METHOD_LEARNING.FLASHCARD);
    }

    function handleGenerateFlashcards() {
        setFlashcardTab('browse');
        setTab(METHOD_LEARNING.FLASHCARD);
    }

    function handleTakeQuiz() {
        setTab(METHOD_LEARNING.QUIZ);
    }

    return (
        <div className="container mx-auto flex min-h-full max-w-4xl flex-col gap-5 pt-8">
            {/* --- HEADER --- */}
            <div>
                <div className="flex items-start justify-between gap-4">
                    <h1 className="text-base font-bold leading-snug">{topic.name}</h1>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="-mt-3 size-11 shrink-0 rounded-2xl"
                        onClick={handleUpdateModalOpen}
                    >
                        <SquarePen className="size-[18px] text-muted-foreground" />
                        <span className="sr-only">{tOverview('header.editLesson')}</span>
                    </Button>

                    <UpdateTopicModal
                        isOpen={isEditOpen}
                        setIsOpen={setIsEditOpen}
                        topic={editingTopic}
                        onSubmit={handleUpdateSubmit}
                        loading={updateTopicLoading}
                    />
                </div>

                {topic.description && <p className="-mt-2 text-sm text-muted-foreground">{topic.description}</p>}
            </div>

            {/* --- TODAY + PROGRESS --- */}
            {lessonToday.status === 'loading' && <Skeleton className="h-48 w-full rounded-xl" />}

            {lessonToday.status === 'error' && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border p-4" role="alert">
                    <span className="text-sm text-muted-foreground">{tOverview('today.loadError')}</span>
                    <Button variant="outline" className="h-11 rounded-2xl px-5" onClick={reloadLessonToday}>
                        {tOverview('today.retry')}
                    </Button>
                </div>
            )}

            {lessonToday.status === 'ready' && isTodayCollapsed && (
                <TodayStrip today={lessonToday.today} onStart={handleStart} onExpand={() => setIsTodayExpanded(true)} />
            )}

            {lessonToday.status === 'ready' && !isTodayCollapsed && (
                <>
                    <TodayPanel
                        today={lessonToday.today}
                        now={lessonToday.now}
                        onStart={handleStart}
                        onGenerateFlashcards={handleGenerateFlashcards}
                        onTakeQuiz={handleTakeQuiz}
                        onCollapse={inConversation ? () => setIsTodayExpanded(false) : undefined}
                    />
                    <ProgressBar progress={lessonToday.progress} lastQuiz={lessonToday.lastQuiz} />
                </>
            )}

            {/* --- CHAT --- */}
            <LessonChat />
        </div>
    );
}
