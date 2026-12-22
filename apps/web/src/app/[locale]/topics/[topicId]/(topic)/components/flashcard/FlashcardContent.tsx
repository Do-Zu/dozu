'use client';

import { Edit, Gamepad2, GraduationCap, LayoutGrid, Settings } from 'lucide-react';
import { useMemo } from 'react';
import LearningFlashcards from './learning/LearningFlashcards';
import { UserTrackingProvider } from '@/contexts/tracking/UserTrackingContext';
import FlashcardSettings from './settings/FlashcardSettings';
import TopicFlashcardsEdit from './edit/TopicFlashcardsEdit';
import { Tabs, TabsContent, TabsList } from '@/components/ui/tabs';
import { FitTabTrigger } from '../ui/FitTabTrigger';
import GamesContent from '../games/GamesContent';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import TopicFlashcardsBrowse from './browse/TopicFlashcardsBrowse';
import { useTranslations } from 'next-intl';

export type FlashcardTab = 'browse' | 'learning' | 'edit' | 'settings' | 'games';
export enum FlashcardTabEnum {
    BROWSE = 'browse',
    LEARNING = 'learning',
    EDIT = 'edit',
    SETTINGS = 'settings',
    GAMES = 'games',
}

export default function FlashcardContent() {
    const tTabs = useTranslations('flashcard.tabs');
    const tStudy = useTranslations('flashcard.study');
    const availableFlashcardTabs: FlashcardTab[] = useMemo(
        () => ['browse', 'learning', 'edit', 'settings', 'games'],
        [],
    );

    const itemIcons: { item: FlashcardTab; icon: JSX.Element }[] = [
        { item: 'browse', icon: <LayoutGrid className="size-4" /> },
        { item: 'learning', icon: <GraduationCap className="size-4" /> },
        { item: 'edit', icon: <Edit className="size-4" /> },
        { item: 'settings', icon: <Settings className="size-4" /> },
        { item: 'games', icon: <Gamepad2 className="size-4" /> },
    ];

    const tabLabels: Record<FlashcardTab, string> = {
        browse: tTabs('browse'),
        learning: tStudy('learning'),
        edit: tStudy('edit'),
        settings: tTabs('settings'),
        games: tTabs('games'),
    };

    const { flashcardTab, setFlashcardTab } = useTopicWorkspace();

    function handleModeSelect(mode: string) {
        if (!availableFlashcardTabs.includes(mode as FlashcardTab)) return;
        setFlashcardTab(mode as FlashcardTab);
    }

    return (
        <div className="flex size-full flex-col">
            <Tabs value={flashcardTab} onValueChange={handleModeSelect} className="flex size-full flex-col">
                <div className="flex justify-center [container-type:inline-size]">
                    <TabsList className="flex w-full rounded-2xl p-1 [container-type:inline-size] [@container(min-width:760px)]:w-[70%]">
                        {availableFlashcardTabs.map((item) => (
                            <FitTabTrigger
                                key={item}
                                value={item}
                                label={tabLabels[item]}
                                icon={itemIcons.find((e) => e.item === item)?.icon}
                                active={flashcardTab === item}
                            />
                        ))}
                    </TabsList>
                </div>

                <div className="min-h-0 flex-1">
                    <TabsContent value={FlashcardTabEnum.BROWSE} className="h-full">
                        <TopicFlashcardsBrowse canGenerate />
                    </TabsContent>

                    <TabsContent value={FlashcardTabEnum.LEARNING} className="h-full">
                        <UserTrackingProvider
                            autoStartTracking={true}
                            enableAutoSend={true} // Disable auto-send to prevent duplicate API calls - handleSaveTrackingProgressLearning() handles this
                            minSessionTime={5000} // 5 seconds minimum session// Behavioral tracking
                            learningApiEndpoint="/progress/learning-tracking" // Learning progress tracking
                        >
                            <LearningFlashcards />
                        </UserTrackingProvider>
                    </TabsContent>

                    <TabsContent value={FlashcardTabEnum.EDIT} className="h-full">
                        <TopicFlashcardsEdit />
                    </TabsContent>

                    <TabsContent value={FlashcardTabEnum.SETTINGS} className="h-full overflow-y-auto">
                        <FlashcardSettings />
                    </TabsContent>

                    <TabsContent value={FlashcardTabEnum.GAMES} className="h-full">
                        <GamesContent />
                    </TabsContent>
                </div>
            </Tabs>
        </div>
    );
}
