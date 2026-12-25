import { correctText } from './question.utils';
import { IQuizQuestion, IQuizResultDetail, LessonQuizType } from './quizPlay.types';

/** The results view, for the quiz just taken and for one from the history. */

export interface IQuizResultItem {
    question: IQuizQuestion;
    correct: boolean;
    /** The chosen choice in the question's own `choices`; null for a typed answer. */
    answerIndex: number | null;
    /** The answer in words. Null only for a typed answer of an old quiz, which was not stored. */
    answerText: string | null;
    correctText: string;
}

export interface IQuizResult {
    /** Null for a quiz made before types were stored, which is shown by its `name`. */
    type: LessonQuizType | null;
    /** The stored name; null for the quiz just taken. */
    name: string | null;
    correct: number;
    /** The planned number of questions. */
    total: number;
    answered: number;
    /** When the latest answer was given; null for the quiz just taken. */
    reviewedAt: string | null;
    /** The answered questions. */
    items: IQuizResultItem[];
}

export function toResultItem(
    question: IQuizQuestion,
    answer: { correct: boolean; index: number | null; text: string | null },
): IQuizResultItem {
    return {
        question,
        correct: answer.correct,
        answerIndex: answer.index,
        answerText: answer.text ?? (answer.index === null ? null : (question.choices?.[answer.index] ?? null)),
        correctText: correctText(question),
    };
}

export function mapResultDetail(detail: IQuizResultDetail): IQuizResult {
    return {
        type: detail.type,
        name: detail.name,
        correct: detail.correctAnswersCount,
        total: detail.questionsCount,
        answered: detail.answeredCount,
        reviewedAt: detail.timeReviewed,
        items: detail.questions.map(({ userAnswerCorrect, userAnswerIndex, userAnswerText, ...question }) =>
            toResultItem(
                { ...question, hint: null },
                { correct: userAnswerCorrect, index: userAnswerIndex, text: userAnswerText },
            ),
        ),
    };
}
