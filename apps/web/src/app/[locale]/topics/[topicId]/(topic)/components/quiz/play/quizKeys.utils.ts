import type { QuizSessionState } from './quizSession.store';

export interface IQuizKeyPress {
    /** `KeyboardEvent.key`. */
    key: string;
    inTextField: boolean;
    /** Focus is on a button or link. */
    onControl: boolean;
    /** A menu or dialog is open. */
    overlayOpen: boolean;
    /** Ctrl, Meta, Alt or Shift is held. */
    modifiers: boolean;
}

export type QuizKeyAction = { type: 'choose'; index: number } | { type: 'next' } | { type: 'check' } | { type: 'hint' };

/** What a key does in the quiz, or null to leave it to the browser. */
export function quizKeyAction(press: IQuizKeyPress, state: QuizSessionState): QuizKeyAction | null {
    const { key, inTextField, onControl, overlayOpen, modifiers } = press;
    if (overlayOpen || modifiers || state.phase !== 'question') return null;
    const answering = !state.review && state.status === 'answering';

    if (key === 'Enter') {
        // The browser presses a focused button itself, which must not happen twice.
        if (onControl) return null;
        if (state.canNext) return { type: 'next' };
        return answering && state.kind !== 'choice' && state.draft.trim() ? { type: 'check' } : null;
    }

    if (inTextField) return null;
    if (key.toLowerCase() === 'h') return state.canHint ? { type: 'hint' } : null;
    if (answering && state.kind === 'choice' && /^[1-9]$/.test(key)) {
        const choice = state.choices[Number(key) - 1];
        if (choice) return { type: 'choose', index: choice.index };
    }
    return null;
}
