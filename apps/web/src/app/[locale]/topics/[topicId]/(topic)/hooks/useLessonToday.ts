import { useCallback, useEffect, useState } from 'react';
import { useTopicWorkspace } from '../context/TopicWorkspaceContext';
import flashcardService from '@/services/flashcard/flashcard.service';
import topicService from '@/services/topic/topic.service';
import { quizService } from '@/app/[locale]/quiz/services/quiz.service';
import {
    computeLessonToday,
    getFlashcardProgress,
    getLastQuizScore,
    IFlashcardProgress,
    ILastQuizScore,
    ILessonToday,
    ITrackingRow,
} from '../utils/lessonToday.utils';

interface ILessonTodayData {
    now: Date;
    today: ILessonToday;
    progress: IFlashcardProgress;
    lastQuiz: ILastQuizScore | null;
}

type LessonTodayState =
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | ({ status: 'ready' } & ILessonTodayData);

/**
 * Loads what the Overview needs and applies the counting rules, from one fresh snapshot per visit (the tab unmounts
 * when inactive, so coming back reloads).
 *
 * Order matters: the learning endpoint creates the tracking rows that cards never opened do not have yet, so it runs
 * before the topic endpoint that returns the rows. Its due list, and the card list, are also handed to the
 * workspace, so the Flashcards tab starts on exactly the cards that were counted.
 */
export default function useLessonToday() {
    const { topicId, setFlashcards, setLearningFlashcards } = useTopicWorkspace();
    const [state, setState] = useState<LessonTodayState>({ status: 'loading' });
    const [attempt, setAttempt] = useState(0);

    const reload = useCallback(() => {
        setState({ status: 'loading' });
        setAttempt((n) => n + 1);
    }, []);

    useEffect(() => {
        let cancelled = false;

        async function load() {
            try {
                const [dueCards, flashcards, questionsResponse, historyResponse] = await Promise.all([
                    flashcardService.getDueAnkiCardsForTopic(topicId),
                    flashcardService.getFlashcardsForTopic(topicId),
                    quizService.generateQuiz(String(topicId)),
                    quizService.getQuizHistory(String(topicId)),
                ]);
                // The learning endpoint above has created the missing rows; only now are all the rows there.
                const topic = await topicService.getTopicById(topicId);
                if (cancelled) return;

                const { itemTrackings: rows = [], reviewCardsLeftToday } = topic as typeof topic & {
                    itemTrackings?: ITrackingRow[];
                    reviewCardsLeftToday: number;
                };
                const questions = Array.isArray(questionsResponse?.data) ? questionsResponse.data : [];
                const history = Array.isArray(historyResponse?.data) ? historyResponse.data : [];

                const now = new Date();
                const input = {
                    now,
                    flashcardIds: flashcards.map((card) => card.flashcardId),
                    flashcardRows: rows.filter((row) => row.type === 'flashcard'),
                    questionIds: questions.map((question: { questionId: number }) => question.questionId),
                    questionRows: rows.filter((row) => row.type === 'question'),
                    served: {
                        cardIds: dueCards.map((card) => card.flashcardId),
                        reviewCardsLeft: reviewCardsLeftToday,
                    },
                };

                setFlashcards(flashcards);
                setLearningFlashcards(dueCards);
                setState({
                    status: 'ready',
                    now,
                    today: computeLessonToday(input),
                    progress: getFlashcardProgress(input),
                    lastQuiz: getLastQuizScore(history),
                });
            } catch (error) {
                if (cancelled) return;
                setState({ status: 'error', message: error instanceof Error ? error.message : String(error) });
            }
        }

        void load();
        return () => {
            cancelled = true;
        };
    }, [topicId, attempt, setFlashcards, setLearningFlashcards]);

    return { state, reload };
}
