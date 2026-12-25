/**
 * Whether a key press, or a move of focus, is the quiz's to handle. The page holds more than the quiz (the lesson's
 * material, the timer, the sidebar), and a number typed there must not answer a question.
 */

/**
 * `around`: nothing in particular has the focus. The page itself, something that wraps the quiz, or the button of
 * the tab the quiz is in, which keeps the focus after the tab is opened with it.
 */
export type KeyOrigin = 'quiz' | 'around' | 'elsewhere';

/** The parts of an element the rule reads. */
export interface IScopeElement {
    contains(other: never): boolean;
    closest(selector: string): { id: string } | null;
}

export function keyOrigin(target: IScopeElement | null, root: IScopeElement): KeyOrigin {
    if (!target) return 'around';
    if (root.contains(target as never)) return 'quiz';
    if (target.contains(root as never)) return 'around';
    const panel = root.closest('[role="tabpanel"]')?.id;
    return panel && target.closest(`[aria-controls="${panel}"]`) ? 'around' : 'elsewhere';
}

/**
 * `quizWasLast`: the last press or focus on the page was not somewhere else. Pressing on text in the lesson's
 * material focuses nothing, so where the focus is does not say enough.
 */
export const quizHasKeys = (origin: KeyOrigin, quizWasLast: boolean): boolean =>
    origin === 'quiz' || (origin === 'around' && quizWasLast);
