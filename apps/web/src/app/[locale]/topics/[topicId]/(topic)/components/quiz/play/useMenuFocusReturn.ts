import { useRef } from 'react';

/**
 * A menu gives the focus back to its button when it closes. After a choice that starts a new quiz, the focus goes to
 * the quiz instead, so that the new question keeps the keys and a typed one keeps its field.
 */
export function useMenuFocusReturn() {
    const triggerRef = useRef<HTMLButtonElement>(null);
    const chosen = useRef(false);

    return {
        triggerRef,
        choose() {
            chosen.current = true;
        },
        onCloseAutoFocus(event: Event) {
            if (!chosen.current) return;
            chosen.current = false;
            event.preventDefault();
            const quiz = triggerRef.current?.closest<HTMLElement>('[data-quiz-root]');
            if (quiz && !quiz.contains(document.activeElement)) quiz.focus({ preventScroll: true });
        },
    };
}
