import { ComponentType } from 'react';
import { TypeMethodLearning } from '@/utils/constants/method';

export type TopicWorkspaceTabValue = 'overview' | TypeMethodLearning | 'note';

export interface TabConfig {
    value: TopicWorkspaceTabValue;
    /** Key of the tab's name under `topic.workspace.tabs`. */
    labelKey: 'overview' | 'mindmap' | 'flashcards' | 'quiz' | 'note';
    component: ComponentType;
    icon?: React.ReactNode;
}
