import { METHOD_LEARNING } from '@/utils/constants/method';
import FlashCardTab from '../components/tabs/FlashCardTab';
import MindMapTab from '../components/tabs/MindMapTab';
import OverViewTab from '../components/tabs/OverViewTab';
import QuizTab from '../components/tabs/QuizTab';
import { TabConfig } from '../types';
import NoteTab from '../components/tabs/NoteTab';
import { FileSpreadsheet, Layers, ListChecks, Network, NotebookText } from 'lucide-react';

export const TOPIC_WORKSPACE_TABS: TabConfig[] = [
    {
        value: 'overview',
        labelKey: 'overview',
        component: OverViewTab,
        icon: <FileSpreadsheet className="size-4" />,
    },
    {
        value: METHOD_LEARNING.MINDMAP,
        labelKey: 'mindmap',
        component: MindMapTab,
        icon: <Network className="size-4" />,
    },
    {
        value: METHOD_LEARNING.FLASHCARD,
        labelKey: 'flashcards',
        component: FlashCardTab,
        icon: <Layers className="size-4" />,
    },
    { value: METHOD_LEARNING.QUIZ, labelKey: 'quiz', component: QuizTab, icon: <ListChecks className="size-4" /> },

    { value: 'note', labelKey: 'note', component: NoteTab, icon: <NotebookText className="size-4" /> },
];
