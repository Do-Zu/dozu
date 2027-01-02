import type { Move, Session } from './types';

/**
 * The question that closes a step (docs/whiteboard-step-questions.md): the learner answers by tapping one part of the board. The
 * Local Service writes it in a request of its own, after the steps, and sends it when it has passed its checks; this module
 * decides what the player may do with it. Pure: no React, no clock.
 */

/** What the Local Service sends for a step: the words, the part that answers, and the sentence that helps. */
export interface StepQuestion {
    /** The question: one or two short sentences. */
    ask: string;
    /** The id of the one part of the board that answers it. */
    answer: string;
    /** The reason, said when the answer is right and when it is shown. */
    why: string;
    /** The sentence to tell again after a wrong tap: its step and its number, both from 1. */
    help: { step: number; sentence: number };
}

/** A question the player can ask: the parts that can be tapped are known. */
export interface Question extends StepQuestion {
    /** The parts that can be tapped when the step ends, in the order they were made. */
    parts: QuestionPart[];
}

export interface QuestionPart {
    id: string;
    /** The name the board shows, which a screen reader says. */
    name: string;
}

/** At least this many parts must be on the board, or there is no fair question (as in the Local Service). */
export const MIN_PARTS = 3;

/** The parts that can be tapped when step `index` (from 0) ends: every thing placed and every text written, less what a `keep` sent away. */
export function partsAtEnd(session: Pick<Session, 'steps'>, index: number): QuestionPart[] {
    const parts = new Map<string, QuestionPart>();
    session.steps.slice(0, index + 1).forEach((step) => {
        for (const sentence of step.sentences) {
            for (const move of sentence.moves as Move[]) {
                if (move.type === 'place') parts.set(move.id, { id: move.id, name: move.name });
                else if (move.type === 'write') parts.set(move.id, { id: move.id, name: move.text });
                else if (move.type === 'keep') for (const id of move.go) parts.delete(id);
            }
        }
    });
    return Array.from(parts.values());
}

const words = (text: unknown): text is string => typeof text === 'string' && text.trim().length > 0;

/** Whether what came from the Local Service has the shape of a question (it is never trusted further than that). */
export const isStepQuestion = (value: unknown): value is StepQuestion => {
    const q = value as Partial<StepQuestion> | null;
    return (
        !!q &&
        words(q.ask) &&
        words(q.answer) &&
        words(q.why) &&
        Number.isInteger(q.help?.step) &&
        Number.isInteger(q.help?.sentence)
    );
};

/**
 * The question of step `index` as the player can ask it, or undefined when it cannot be asked fairly: fewer than three parts, an
 * answer that is not one of them, or a sentence to tell again that does not exist in this step or an earlier one.
 */
export function playable(session: Pick<Session, 'steps'>, index: number, given: StepQuestion | undefined): Question | undefined {
    if (!given || !isStepQuestion(given) || index < 0 || index >= session.steps.length) return undefined;
    const parts = partsAtEnd(session, index);
    if (parts.length < MIN_PARTS || !parts.some((part) => part.id === given.answer)) return undefined;
    if (given.help.step < 1 || given.help.step > index + 1) return undefined;
    if (!session.steps[given.help.step - 1].sentences[given.help.sentence - 1]) return undefined;
    return { ask: given.ask, answer: given.answer, why: given.why, help: given.help, parts };
}

/** The questions of all steps that can be asked, by step (from 0). */
export const playableQuestions = (session: Pick<Session, 'steps'>, given: ReadonlyArray<StepQuestion | undefined> | undefined): Array<Question | undefined> =>
    session.steps.map((_, index) => playable(session, index, given?.[index]));

/** Where "questions off" is remembered on this computer. Questions are on until the learner turns them off. */
export const QUESTIONS_KEY = 'dozu.whiteboard.questionsOff';

type Store = Partial<Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>>;

const browserStore = (): Storage | undefined => {
    try {
        return typeof window === 'undefined' ? undefined : window.localStorage;
    } catch {
        return undefined;
    }
};

/** Whether the learner wants the question after each step. The Local Service is told before an explanation is asked for, and is not asked for questions when they are off. */
export const readQuestionsOn = (storage: Store | undefined = browserStore()): boolean => {
    try {
        return storage?.getItem?.(QUESTIONS_KEY) !== '1';
    } catch {
        return true;
    }
};

export const writeQuestionsOn = (storage: Store | undefined, on: boolean): void => {
    try {
        if (on) storage?.removeItem?.(QUESTIONS_KEY);
        else storage?.setItem?.(QUESTIONS_KEY, '1');
    } catch {
        // a full or blocked storage only means the choice is not remembered
    }
};
