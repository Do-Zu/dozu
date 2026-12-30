import { useEffect } from 'react';
import flashcardService from '@/services/flashcard/flashcard.service';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import { watchDueCards } from './watchDueCards';

const ASK_EVERY_MS = 30_000;

/**
 * The due list is read when the lesson opens, so cards that fall due later are not on it. While the study screen has
 * nothing to show, read it again until a card is due. A mind map node's screen passes its `nodeId` and waits for one
 * of its own cards.
 */
export default function useRefreshEmptyQueue(isEmpty: boolean, nodeId?: string) {
    const { topicId, setLearningFlashcards } = useTopicWorkspace();

    useEffect(() => {
        if (!isEmpty) return;
        return watchDueCards(
            async () => {
                const cards = await flashcardService.getDueAnkiCardsForTopic(topicId);
                return !nodeId || cards.some((card) => card.nodeId === nodeId) ? cards : [];
            },
            setLearningFlashcards,
            ASK_EVERY_MS,
        );
    }, [isEmpty, nodeId, topicId, setLearningFlashcards]);
}
