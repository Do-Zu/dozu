import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import LoadingPage from '@/app/loading';
import FlashcardContent from '../flashcard/FlashcardContent';
import DataStatus from '@/components/errors/DataStatus';
import { isNil } from '@/utils';

export default function FlashCardTab() {
    const { flashcards, learningFlashcards, ankiSettings, isFlashcardTabLoading, flashcardTabError } =
        useTopicWorkspace();

    if (isFlashcardTabLoading) return <LoadingPage />;

    if (flashcardTabError) return <DataStatus variant="error" title={flashcardTabError} />;

    if (isNil(learningFlashcards) || isNil(flashcards) || isNil(ankiSettings)) return <DataStatus variant="empty" />;

    return (
        <div className="h-full">
            <FlashcardContent />
        </div>
    );
}
