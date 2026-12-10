import { MindMapProvider } from '@/app/[locale]/mindmap/context/MindMapContext';
import MindmapContent from '../mindmap/MindmapContent';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import { isNil } from '@/utils';
import DataStatus from '@/components/errors/DataStatus';
import LoadingPage from '@/app/loading';

export default function MindmapTab() {
    const { flashcards, learningFlashcards, ankiSettings, isFlashcardTabLoading, flashcardTabError } =
        useTopicWorkspace();

    if (isFlashcardTabLoading) return <LoadingPage />;

    if (flashcardTabError) return <DataStatus variant="error" title={flashcardTabError} />;

    if (isNil(learningFlashcards) || isNil(flashcards) || isNil(ankiSettings)) return <DataStatus variant="empty" />;

    return (
        // <MindMapProvider>
        <div className="h-full">
            <MindmapContent />
        </div>
        // </MindMapProvider>
    );
}
