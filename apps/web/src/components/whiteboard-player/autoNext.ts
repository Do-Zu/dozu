import type { PlayerState, Timeline } from './engine';

/**
 * A step that ends without a question goes on to the next one by itself (docs/whiteboard-step-questions.md, "A step without a
 * question"). This is the decision, pure: what the player does about it at this moment. The timer that follows it is
 * `autoNextClock.ts`.
 *
 * - `off`: nothing goes on by itself. The step has a question (it never goes on, not while the question waits, not in the help, not
 *   after the reason), or it is not at its end, or the learner stayed, or the explanation was lost at its last step.
 * - `hold`: the step has no question yet, but one may still come for it (the questions come after all the steps, in step order, so a
 *   step can end before its question exists): nothing goes on until the question is known, for at most `QUESTION_HOLD_MS`.
 * - `count`: the `AUTO_NEXT_MS` that end in what Next does.
 */

/** How long a step that ended without a question waits before it goes on. One value, not scaled by the speed button. */
export const AUTO_NEXT_MS = 5000;

/** How long the wait for a question that may still come for the step lasts at most, from the end of the step. Then `AUTO_NEXT_MS` start anyway. */
export const QUESTION_HOLD_MS = 15000;

export type AutoNextStage = 'off' | 'hold' | 'count';

/**
 * Whether a question may still come for the step: no, when it has one, when a question for a later step has arrived (they come in
 * step order), or when the questions are over (the request ended, failed, was cut, was never sent, or was turned off).
 * `questions` is undefined when none are asked for at all.
 */
export const questionsSettled = ({ questions, step, over }: { questions: ReadonlyArray<unknown> | undefined; step: number; over: boolean }): boolean =>
    !questions || over || questions.some((question, index) => index >= step && question !== undefined);

export interface AutoNextInput {
    timeline: Timeline;
    state: PlayerState;
    /** A question may no longer come for the step that is at its end (`questionsSettled`). */
    settled: boolean;
    /** The learner paused, or touched the board: the step stays until one is told again. */
    stayed: boolean;
    /** The explanation was lost at its last step, and the learner is told so: they decide. */
    lostHere: boolean;
}

export const autoNext = ({ timeline, state, settled, stayed, lostHere }: AutoNextInput): AutoNextStage => {
    const here = timeline.sentences[state.g];
    if (!here || state.phase !== 'ended' || state.beat !== 'sentence' || state.waiting) return 'off';
    if (timeline.questions[here.step] || stayed || lostHere) return 'off';
    return settled ? 'count' : 'hold';
};
