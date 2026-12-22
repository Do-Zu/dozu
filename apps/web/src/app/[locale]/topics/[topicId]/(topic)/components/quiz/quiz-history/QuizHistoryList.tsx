'use client';

import { useTranslations } from 'next-intl';
import QuizCard from '../ui/QuizCard';
import { QuizHistoryItem } from '../../../hooks/useQuizWorkspace';

interface Props {
    items: QuizHistoryItem[];
    onSelect: (item: QuizHistoryItem) => void;
}

export default function QuizHistoryList({ items, onSelect }: Props) {
    const t = useTranslations('quiz');

    if (items.length === 0) {
        return <p className="text-sm text-muted-foreground">{t('history.empty')}</p>;
    }

    return (
        <div className="space-y-3">
            {items.map((quiz) => (
                <QuizCard
                    key={quiz.quizResultId}
                    quizId={quiz.quizId}
                    quizTitle={quiz.quizTitle || t('common.quizNumber', { id: quiz.quizId })}
                    correctAnswersCount={quiz.correctAnswersCount}
                    questionsCount={quiz.questionsCount}
                    timeReviewed={quiz.timeReviewed}
                    onClick={() => onSelect(quiz)}
                />
            ))}
        </div>
    );
}
