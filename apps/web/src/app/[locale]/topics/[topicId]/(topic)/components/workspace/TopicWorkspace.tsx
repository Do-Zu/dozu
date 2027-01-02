import { useEffect, useMemo } from 'react';
import useFetch from '@/hooks/useFetch';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import { Button } from '@/components/ui/button';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Maximize, Minimize } from 'lucide-react';
import { Tabs } from '@/components/ui/tabs';
import { useTranslations } from 'next-intl';
import { TopicWorkspaceTabValue } from '../../types';
import LearningMaterial from '../material/LearningMaterial';
import { ITopic } from '@/app/[locale]/topics/types/topic.type';
import LoadingPage from '@/app/loading';
import DataStatus from '@/components/errors/DataStatus';
import topicService from '@/services/topic/topic.service';
import { isEmpty } from '@/utils';
import flashcardUtils from '../../utils/flashcard.utils';
import { ActiveDot } from '../ui/ActiveDot';
import { FitTabsList, FitTabTrigger } from '../ui/FitTabs';
import {
    clearHiddenNodes,
    clearNodeSelection,
    clearSelectedNodeData,
    closeSheet,
    turnOffMultiSelectMode,
} from '@/stores/features/mindmap/selectedNodeSlice';
import { TOPIC_WORKSPACE_TABS } from '../../layout/config.layout';
import Pomodoro from '@/components/pomodoro/Pomodoro';
import { useAppDispatch } from '@/stores/hooks';
import ScheduleDialog from '../schedule/ScheduleDialog';
import LessonBoardPanel from '../board/LessonBoardPanel';
import UnsavedBoardNotice from '../board/UnsavedBoardNotice';
import { useLessonBoardOptional } from '../../context/LessonBoardContext';
import { KeepAliveTabsContent } from './KeepAliveTab';
import { cn } from '@/lib/utils';

export default function TopicWorkspace(): JSX.Element {
    const tabs = TOPIC_WORKSPACE_TABS;
    const t = useTranslations('topic.workspace.tabs');

    const {
        topic,
        topicId,
        setTopic,
        isPdfViewerFullscreen,
        setTab,
        tab,
        flashcards,
        learningFlashcards,
        isLearningContentFullscreen,
        setIsLearningContentFullscreen,
        isPipMode,
    } = useTopicWorkspace();

    function handleScreenModeToggle(): void {
        setIsLearningContentFullscreen((prev) => !prev);
    }

    function handleTabChange(value: string): void {
        setTab(value as TopicWorkspaceTabValue);
    }

    const {
        data: topicContent,
        loading: topicContentLoading,
        error: topicContentError,
    } = useFetch<ITopic>(() => topicService.getTopicById(topicId));

    const dispatch = useAppDispatch();
    const lessonBoard = useLessonBoardOptional();
    const boardOpen = lessonBoard !== null && lessonBoard.state.phase !== 'closed';

    useEffect(() => {
        return () => {
            dispatch(clearNodeSelection());
            dispatch(turnOffMultiSelectMode());
            dispatch(closeSheet());
            dispatch(clearSelectedNodeData());
            dispatch(clearHiddenNodes());
        };
    }, []);

    useEffect(() => {
        setTopic(topicContent);
    }, [topicContent]);

    useEffect(() => {
        if (!flashcards || !learningFlashcards) return;
        // recalculate flashcard counts
        setTopic((prev) => {
            if (!prev) return prev;
            const updatedFlashcardCounts = flashcardUtils.recalculateFlashcardCounts({
                flashcards,
                learningFlashcards,
            });
            return { ...prev, flashcardCounts: updatedFlashcardCounts };
        });
    }, [flashcards, learningFlashcards]);

    if (topicContentLoading) return <LoadingPage />;

    if (topicContentError) return <DataStatus variant="error" title={topicContentError} />;

    if (isEmpty(topic)) return <DataStatus variant="empty" />;

    return (
        <div className="h-full w-full overflow-hidden rounded-lg border bg-background">
            <ResizablePanelGroup direction="horizontal" className="h-full min-h-0">
                {/* in PiP mode the panel takes no room but stays drawn: the floating video lives inside it */}
                <ResizablePanel
                    defaultSize={35}
                    minSize={35}
                    className={isPipMode ? 'invisible !flex-[0_0_0px]' : isLearningContentFullscreen ? 'hidden' : ''}
                >
                    <div className="flex h-full flex-col p-4">
                        <LearningMaterial />
                    </div>
                </ResizablePanel>

                <ResizableHandle
                    withHandle
                    className={isPipMode || isLearningContentFullscreen || isPdfViewerFullscreen ? 'hidden' : ''}
                />

                <ResizablePanel
                    defaultSize={65}
                    minSize={35}
                    className={isPipMode ? '!flex-[1_1_0px]' : isPdfViewerFullscreen ? 'hidden' : ''}
                >
                    <div className="flex h-full min-h-0 flex-col overflow-hidden">
                        {!boardOpen && <UnsavedBoardNotice />}
                        {boardOpen ? (
                            <LessonBoardPanel />
                        ) : (
                            <Tabs value={tab} onValueChange={handleTabChange} className="flex min-h-0 flex-1 flex-col">
                                {/* a narrow panel gives the tabs a row of their own */}
                                <div
                                    className={cn(
                                        'relative z-40 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 py-4 [container-type:inline-size]',
                                        isPipMode && 'hidden',
                                    )}
                                >
                                    <div className="flex items-center gap-2">
                                        <ScheduleDialog />
                                        <Pomodoro className="mx-0" />
                                    </div>

                                    <div className="order-last flex min-w-0 basis-full justify-center [@container(min-width:640px)]:order-none [@container(min-width:640px)]:grow [@container(min-width:640px)]:basis-0">
                                        <FitTabsList className="w-full max-w-4xl rounded-2xl">
                                            {tabs.map(({ value, labelKey, icon }) => (
                                                <FitTabTrigger
                                                    key={value}
                                                    value={value}
                                                    label={t(labelKey)}
                                                    icon={icon}
                                                    active={tab === value}
                                                >
                                                    {tab === value && <ActiveDot isActive />}
                                                </FitTabTrigger>
                                            ))}
                                        </FitTabsList>
                                    </div>

                                    <Button variant="ghost" size="icon" onClick={handleScreenModeToggle}>
                                        {isLearningContentFullscreen ? (
                                            <Minimize className="size-4" />
                                        ) : (
                                            <Maximize className="size-4" />
                                        )}
                                    </Button>
                                </div>

                                <div className="relative min-h-0 flex-1 overflow-y-auto px-6 pb-4">
                                    {tabs.map((t) => (
                                        <KeepAliveTabsContent
                                            key={t.value}
                                            value={t.value}
                                            active={tab === t.value}
                                            className="m-0 h-full focus-visible:ring-0"
                                        >
                                            <t.component />
                                        </KeepAliveTabsContent>
                                    ))}
                                </div>
                            </Tabs>
                        )}
                    </div>
                </ResizablePanel>
            </ResizablePanelGroup>
        </div>
    );
}
