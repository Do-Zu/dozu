import type { Phase } from '@/components/whiteboard-player/engine';

/**
 * Whether the lesson column of the sample page is shown. The final picture lights no line of the lesson, so the page folds
 * the column away for it and brings it back with the steps. What the learner chooses by hand wins: the page brings back
 * only what it folded itself.
 */
export interface LessonColumn {
    hidden: boolean;
    /** The page folded it (and the learner has not touched it since). */
    folded: boolean;
}

export type LessonColumnEvent = { type: 'phase'; phase: Phase } | { type: 'toggle' };

export const START: LessonColumn = { hidden: false, folded: false };

export const lessonColumn = (state: LessonColumn, event: LessonColumnEvent): LessonColumn => {
    if (event.type === 'toggle') return { hidden: !state.hidden, folded: false };
    if (event.phase === 'whole') return state.hidden ? state : { hidden: true, folded: true };
    return state.folded ? { hidden: false, folded: false } : state;
};
