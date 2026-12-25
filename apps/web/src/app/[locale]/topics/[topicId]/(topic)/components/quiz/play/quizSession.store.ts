import { correctText, IShownChoice, matchesBlank, questionKind, QuestionKind, visibleChoices } from './question.utils';
import type { QuizPlayApi } from './quizPlay.service';
import { IQuizQuestion, LessonQuizType, QuizLength } from './quizPlay.types';
import { IQuizResult, toResultItem } from './quizResult.utils';
import type { SaveQueue } from './saveQueue.store';

/**
 * A lesson's quiz with no React in it: what is shown, what each action does and when an answer is saved. The
 * components only draw the snapshot and call these.
 */

export const QUIZ_LENGTHS: readonly QuizLength[] = [5, 10, 20, 'all'];
const DEFAULT_LENGTH: QuizLength = 10;
const LENGTH_KEY = 'dozu.quiz.length';
const SAVE_WAIT_MS = 2000;
/** How long a right choice or blank stays on screen. */
export const ADVANCE_DELAY_MS = 1500;

/** One piece of the progress line. */
export type PieceState = 'right' | 'wrong' | 'current' | 'todo';

/** `selfCheck`: the answer check failed, so the Learner says whether the answer matches. */
export type QuestionStatus = 'answering' | 'checking' | 'selfCheck' | 'right' | 'wrong';

export interface IQuestionPhase {
    phase: 'question';
    /** Looks up this quiz's unsaved and failed answers in the save queue. */
    quizKey: string;
    /** "Retry wrong ones": nothing is saved. */
    practice: boolean;
    /** Index of the shown question, from 0. */
    position: number;
    total: number;
    pieces: PieceState[];
    question: IQuizQuestion;
    kind: QuestionKind;
    choices: IShownChoice[];
    correctText: string;
    /** An earlier question shown again after Back: read only. */
    review: boolean;
    status: QuestionStatus;
    /** What is typed for a blank or a free response. */
    draft: string;
    /** The chosen choice, as an index of the question's own `choices`. */
    answerIndex: number | null;
    /** The typed answer, once checked. */
    answerText: string | null;
    guessed: boolean;
    /** Whether "I guessed" can still change the saved answer. */
    canGuess: boolean;
    canHint: boolean;
    hintShown: boolean;
    /** Whether to offer "Why?". */
    canExplain: boolean;
    explanationShown: boolean;
    /** The timer to the next question is running. */
    advancing: boolean;
    canNext: boolean;
    canBack: boolean;
}

export type QuizSessionPhase =
    | { phase: 'loading' }
    | { phase: 'error' }
    /** The lesson has no questions. */
    | { phase: 'empty' }
    /** A Smart mix has nothing to serve. */
    | { phase: 'caughtUp'; nextReview: string | null }
    | IQuestionPhase
    | { phase: 'results'; quizKey: string; practice: boolean; result: IQuizResult };

export type QuizSessionState = {
    /** The type of the quiz loading or shown. */
    type: LessonQuizType;
    length: QuizLength;
} & QuizSessionPhase;

export interface IQuizSessionConfig {
    topicId: number;
    api: Pick<QuizPlayApi, 'next' | 'checkAnswer'>;
    queue: Pick<SaveQueue, 'push' | 'whenIdle'>;
    /** Where the length is remembered; `localStorage` unless given. */
    storage?: Pick<Storage, 'getItem' | 'setItem'>;
    randomKey?: () => string;
}

interface IEntry {
    question: IQuizQuestion;
    status: QuestionStatus;
    draft: string;
    answerIndex: number | null;
    answerText: string | null;
    guessed: boolean;
    hintShown: boolean;
    explanationShown: boolean;
    /** Handed to the save queue. */
    queued: boolean;
}

interface IQuiz {
    key: string;
    type: LessonQuizType;
    practice: boolean;
    entries: IEntry[];
    /** The question being worked on. */
    current: number;
    /** The question shown, `current` or an earlier one. */
    view: number;
    done: boolean;
}

type Screen =
    | Extract<QuizSessionPhase, { phase: 'loading' | 'error' | 'empty' | 'caughtUp' }>
    | { phase: 'quiz'; quiz: IQuiz };

// randomUUID is missing outside a secure context.
const randomQuizKey = () =>
    globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

const newEntry = (question: IQuizQuestion): IEntry => ({
    question,
    status: 'answering',
    draft: '',
    answerIndex: null,
    answerText: null,
    guessed: false,
    hintShown: false,
    explanationShown: false,
    queued: false,
});

const isGraded = (entry: IEntry) => entry.status === 'right' || entry.status === 'wrong';
const kindOf = (entry: IEntry) => questionKind(entry.question.questionType);
const has = (text: string | null) => !!text?.trim();

const canGuess = ({ practice, view, current, entries }: IQuiz) =>
    !practice && view === current && entries[view].status === 'right' && !entries[view].queued;

export function createQuizSession(config: IQuizSessionConfig) {
    const { topicId, api, queue, randomKey = randomQuizKey } = config;
    // Reading `localStorage` can itself throw, so it is only touched inside a `try`.
    const device = () => config.storage ?? localStorage;

    const readLength = (): QuizLength => {
        try {
            const stored = device().getItem(LENGTH_KEY);
            return QUIZ_LENGTHS.find((length) => String(length) === stored) ?? DEFAULT_LENGTH;
        } catch {
            return DEFAULT_LENGTH;
        }
    };

    let type: LessonQuizType = 'smart';
    let length = readLength();
    let screen: Screen = { phase: 'loading' };
    /** Counts starts, so the reply to an earlier one is dropped. */
    let generation = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const listeners = new Set<() => void>();

    const questionPhase = (quiz: IQuiz): IQuestionPhase => {
        const { entries, current, view } = quiz;
        const entry = entries[view];
        const review = view < current;
        return {
            phase: 'question',
            quizKey: quiz.key,
            practice: quiz.practice,
            position: view,
            total: entries.length,
            pieces: entries.map((other, index) => {
                if (other.status === 'right' || other.status === 'wrong') return other.status;
                return index === current ? 'current' : 'todo';
            }),
            question: entry.question,
            kind: kindOf(entry),
            choices: visibleChoices(entry.question.choices),
            correctText: correctText(entry.question),
            review,
            status: entry.status,
            draft: entry.draft,
            answerIndex: entry.answerIndex,
            answerText: entry.answerText,
            guessed: entry.guessed,
            canGuess: canGuess(quiz),
            canHint: has(entry.question.hint) && !entry.hintShown,
            hintShown: entry.hintShown,
            canExplain: isGraded(entry) && has(entry.question.explain) && !entry.explanationShown,
            explanationShown: entry.explanationShown,
            advancing: timer !== null,
            canNext: review || isGraded(entry),
            canBack: view > 0,
        };
    };

    const resultsPhase = (quiz: IQuiz): QuizSessionPhase => ({
        phase: 'results',
        quizKey: quiz.key,
        practice: quiz.practice,
        result: {
            type: quiz.type,
            name: null,
            correct: quiz.entries.filter((entry) => entry.status === 'right').length,
            total: quiz.entries.length,
            answered: quiz.entries.length,
            reviewedAt: null,
            items: quiz.entries.map((entry) =>
                toResultItem(entry.question, {
                    correct: entry.status === 'right',
                    index: entry.answerIndex,
                    text: entry.answerText,
                }),
            ),
        },
    });

    const compute = (): QuizSessionState => {
        const phase =
            screen.phase !== 'quiz'
                ? screen
                : screen.quiz.done
                  ? resultsPhase(screen.quiz)
                  : questionPhase(screen.quiz);
        return { type, length, ...phase };
    };

    let snapshot = compute();
    const publish = () => {
        snapshot = compute();
        listeners.forEach((listener) => listener());
    };
    const show = (next: Screen) => {
        screen = next;
        publish();
    };

    const newQuiz = (questions: IQuizQuestion[], quizType: LessonQuizType, practice: boolean): IQuiz => ({
        key: randomKey(),
        type: quizType,
        practice,
        entries: questions.map(newEntry),
        current: 0,
        view: 0,
        done: false,
    });

    /** The quiz still being answered. */
    const activeQuiz = () => (screen.phase === 'quiz' && !screen.quiz.done ? screen.quiz : null);

    /** The current question, when it is the one on screen. */
    const openQuestion = () => {
        const quiz = activeQuiz();
        return quiz && quiz.view === quiz.current ? { quiz, entry: quiz.entries[quiz.current] } : null;
    };

    const stopTimer = () => {
        if (timer !== null) clearTimeout(timer);
        timer = null;
    };

    /** Hands an answer to the queue, once. */
    const save = (quiz: IQuiz, entry: IEntry) => {
        if (quiz.practice || entry.queued) return;
        entry.queued = true;
        const correct = entry.status === 'right';
        queue.push({
            quizKey: quiz.key,
            topicId,
            type: quiz.type,
            questionsCount: quiz.entries.length,
            answer: {
                questionId: entry.question.questionId,
                correct,
                userAnswerIndex: entry.answerIndex,
                ...(entry.answerText !== null ? { userAnswerText: entry.answerText } : {}),
                ...(correct ? { confidence: entry.guessed ? 1 : 2 } : {}),
            },
        });
    };

    /** Saves a right answer that was held back so that "I guessed" could still change it. */
    const flush = (quiz: IQuiz) => {
        const entry = quiz.entries[quiz.current];
        if (isGraded(entry)) save(quiz, entry);
    };

    const leave = () => {
        const quiz = activeQuiz();
        if (quiz) flush(quiz);
        stopTimer();
    };

    const advance = (quiz: IQuiz) => {
        flush(quiz);
        stopTimer();
        if (quiz.current === quiz.entries.length - 1) quiz.done = true;
        else quiz.view = quiz.current += 1;
        publish();
    };

    const grade = (quiz: IQuiz, entry: IEntry, correct: boolean, selfMarked = false) => {
        entry.status = correct ? 'right' : 'wrong';
        if (!correct) entry.explanationShown = has(entry.question.explain);
        if (!correct || selfMarked) save(quiz, entry);
        // A question the Learner has gone back from does not move on by itself.
        if (correct && kindOf(entry) !== 'free' && quiz.view === quiz.current) {
            timer = setTimeout(() => advance(quiz), ADVANCE_DELAY_MS);
        }
        publish();
    };

    async function check(): Promise<void> {
        const open = openQuestion();
        if (!open || open.entry.status !== 'answering' || kindOf(open.entry) === 'choice') return;
        const { quiz, entry } = open;
        const answer = entry.draft.trim();
        if (!answer) return;

        entry.answerText = answer;
        const expected = correctText(entry.question);
        if (kindOf(entry) === 'blank' && matchesBlank(answer, expected)) return grade(quiz, entry, true);

        entry.status = 'checking';
        publish();
        let correct: boolean;
        try {
            ({ isCorrect: correct } = await api.checkAnswer({
                topicId,
                question: entry.question.questionText,
                questionType: entry.question.questionType ?? '',
                pattern: expected,
                query: answer,
            }));
        } catch {
            if (activeQuiz() !== quiz) return;
            entry.status = 'selfCheck';
            publish();
            return;
        }
        if (activeQuiz() === quiz) grade(quiz, entry, correct);
    }

    async function start(options: { type?: LessonQuizType } = {}): Promise<void> {
        leave();
        const mine = ++generation;
        const stale = () => mine !== generation;
        type = options.type ?? 'smart';
        show({ phase: 'loading' });

        try {
            // Without this wait, a new Smart mix would serve again what was just answered.
            await queue.whenIdle(SAVE_WAIT_MS);
            if (stale()) return;
            let next = await api.next(topicId, type, length);
            if (stale()) return;
            if (!next.questions.length && next.hasQuestions && type !== 'smart') {
                type = 'smart';
                next = await api.next(topicId, type, length);
                if (stale()) return;
            }

            if (!next.hasQuestions) show({ phase: 'empty' });
            else if (!next.questions.length) show({ phase: 'caughtUp', nextReview: next.nextReview });
            else show({ phase: 'quiz', quiz: newQuiz(next.questions, type, false) });
        } catch {
            if (!stale()) show({ phase: 'error' });
        }
    }

    return {
        /** Loads a new quiz, leaving the one shown. */
        start,

        /** Loads the same type again, after a load error. */
        retry: () => start({ type }),

        /** "Another quiz". */
        another: () => start({ type: type === 'due' ? 'smart' : type }),

        setLength(next: QuizLength) {
            length = next;
            try {
                device().setItem(LENGTH_KEY, String(next));
            } catch {
                // the length then lasts as long as this session
            }
            return start({ type });
        },

        /** The Quiz tab is closing. `start` brings the session back. */
        dispose() {
            leave();
            generation += 1;
            show({ phase: 'loading' });
        },

        /** A practice run of the questions got wrong in the results shown. Nothing of it is saved. */
        retryWrong() {
            if (screen.phase !== 'quiz' || !screen.quiz.done) return;
            const wrong = screen.quiz.entries
                .filter((entry) => entry.status === 'wrong')
                .map((entry) => entry.question);
            if (wrong.length) show({ phase: 'quiz', quiz: newQuiz(wrong, screen.quiz.type, true) });
        },

        /** Picks a choice by its index in the question's own `choices`. */
        choose(index: number) {
            const open = openQuestion();
            if (!open || open.entry.status !== 'answering' || kindOf(open.entry) !== 'choice') return;
            const { quiz, entry } = open;
            if (!visibleChoices(entry.question.choices).some((choice) => choice.index === index)) return;
            entry.answerIndex = index;
            grade(quiz, entry, index === entry.question.correctIndex);
        },

        setDraft(text: string) {
            const open = openQuestion();
            if (!open || open.entry.status !== 'answering') return;
            open.entry.draft = text;
            publish();
        },

        /** Checks the typed answer. Ignored when it is empty or already being checked. */
        check,

        /** The Learner's own verdict, after the answer check failed. */
        selfMark(right: boolean) {
            const open = openQuestion();
            if (open?.entry.status === 'selfCheck') grade(open.quiz, open.entry, right, true);
        },

        toggleGuessed() {
            const quiz = activeQuiz();
            if (!quiz || !canGuess(quiz)) return;
            quiz.entries[quiz.view].guessed = !quiz.entries[quiz.view].guessed;
            publish();
        },

        showHint() {
            const quiz = activeQuiz();
            if (!quiz || !has(quiz.entries[quiz.view].question.hint)) return;
            quiz.entries[quiz.view].hintShown = true;
            publish();
        },

        /** "Why?": stops the timer, saves the answer and waits for Next. */
        showExplanation() {
            const quiz = activeQuiz();
            const entry = quiz?.entries[quiz.view];
            if (!quiz || !entry || !isGraded(entry) || !has(entry.question.explain)) return;
            entry.explanationShown = true;
            if (quiz.view === quiz.current) {
                stopTimer();
                flush(quiz);
            }
            publish();
        },

        next() {
            const quiz = activeQuiz();
            if (!quiz) return;
            if (quiz.view < quiz.current) {
                quiz.view += 1;
                publish();
            } else if (isGraded(quiz.entries[quiz.current])) {
                advance(quiz);
            }
        },

        back() {
            const quiz = activeQuiz();
            if (!quiz || quiz.view === 0) return;
            flush(quiz);
            stopTimer();
            quiz.view -= 1;
            publish();
        },

        getSnapshot: () => snapshot,
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
    };
}

export type QuizSession = ReturnType<typeof createQuizSession>;
