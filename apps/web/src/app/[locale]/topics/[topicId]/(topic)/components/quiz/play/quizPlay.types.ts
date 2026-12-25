/** The types of `apps/api/src/dtos/quiz/quiz.dto.ts`, as the lesson quiz sends and receives them. */

export type LessonQuizType = 'smart' | 'all' | 'new' | 'learning' | 'review' | 'weak' | 'wrong' | 'due';

export type QuizLength = 5 | 10 | 20 | 'all';

/** 1 for a guess, 2 otherwise. Sent with right answers only. */
export type AnswerConfidence = 1 | 2;

/** What showing and grading a question needs; a past quiz sends no more than this. */
export interface IQuizQuestion {
    questionId: number;
    questionText: string;
    choices: string[] | null;
    correctIndex: number | null;
    questionType: string | null;
    explain: string | null;
    hint: string | null;
}

export interface INextQuestion extends IQuizQuestion {
    topicId: number;
    createdAt: string | null;
}

/** `GET /quiz/next` */
export interface INextQuiz {
    type: LessonQuizType;
    /** Already shuffled. */
    questions: INextQuestion[];
    /** Whether the lesson has any question at all. */
    hasQuestions: boolean;
    nextReview: string | null;
}

/** `GET /quiz/counts`: how many questions each type has. */
export type IQuizCounts = Record<Exclude<LessonQuizType, 'smart'>, number>;

/** Body of `POST /quiz/answers`. */
export interface ISaveAnswerBody {
    quizKey: string;
    topicId: number;
    type: LessonQuizType;
    questionsCount: number;
    answer: {
        questionId: number;
        correct: boolean;
        userAnswerIndex: number | null;
        userAnswerText?: string | null;
        confidence?: AnswerConfidence;
    };
}

export interface ISavedAnswer {
    quizId: number;
    quizResultId: number;
    finished: boolean;
}

/** One row of `GET /quiz/history`, newest first. */
export interface IQuizHistoryRow {
    quizResultId: number;
    quizId: number;
    name: string;
    /** Null for a quiz made before types were stored. */
    type: LessonQuizType | null;
    correctAnswersCount: number;
    questionsCount: number;
    answeredCount: number;
    timeReviewed: string;
    /** Null while the quiz is unfinished. */
    finishedAt: string | null;
}

/** `GET /quiz/history/:quizResultId`. Only answered questions are listed. */
export interface IQuizResultDetail extends IQuizHistoryRow {
    questions: (Omit<IQuizQuestion, 'hint'> & {
        userAnswerCorrect: boolean;
        userAnswerIndex: number | null;
        userAnswerText: string | null;
    })[];
}

export interface IAnswerCheckInput {
    topicId: number;
    question: string;
    questionType: string;
    /** The suggested answer. */
    pattern: string;
    /** The Learner's answer. */
    query: string;
}

/** `POST /feynman/compare/similarity` */
export interface IAnswerCheck {
    similarityAnswer: number;
    score: number;
    maxScore: number;
    isCorrect: boolean;
}
