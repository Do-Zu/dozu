import { RefObject, useCallback, useEffect, useRef } from 'react';
import { keyOrigin, quizHasKeys } from './quizKeyScope.utils';
import { QuizKeyAction, quizKeyAction } from './quizKeys.utils';
import type { QuizSession } from './quizSession.store';
import { useTabShown } from '../../workspace/KeepAliveTab';

const TEXT_FIELD =
    'textarea, select, input:not([type="button"], [type="checkbox"], [type="radio"], [type="submit"]), [contenteditable]:not([contenteditable="false"])';
const CONTROL = 'button, a[href], summary, [role="button"], [role="tab"], [role^="menuitem"]';
const OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/** A menu or dialog is open. One that is closing or hidden does not count. */
const overlayOpen = () =>
    Array.from(document.querySelectorAll(OVERLAY)).some(
        (element) => element.getAttribute('data-state') !== 'closed' && element.getClientRects().length > 0,
    );

function run(session: QuizSession, action: QuizKeyAction) {
    if (action.type === 'choose') session.choose(action.index);
    else if (action.type === 'next') session.next();
    else if (action.type === 'check') void session.check();
    else session.showHint();
}

/**
 * The quiz's one key listener. Returns `mayFocus`, which says whether the quiz may move the focus: only when it
 * already has the keys and no menu or dialog is open, so it is never pulled out of another part of the page.
 */
export function useQuizKeys(session: QuizSession, rootRef: RefObject<HTMLElement>) {
    const quizWasLast = useRef(true);
    const shown = useTabShown();

    useEffect(() => {
        const note = (event: Event) => {
            const root = rootRef.current;
            if (root) quizWasLast.current = keyOrigin(event.target as Element, root) !== 'elsewhere';
        };

        const onKeyDown = (event: KeyboardEvent) => {
            const root = rootRef.current;
            if (!root || event.defaultPrevented || event.isComposing) return;
            const target = event.target as Element;
            if (!quizHasKeys(keyOrigin(target, root), quizWasLast.current)) return;
            if (event.repeat) {
                // A held Enter would otherwise press the button the focus has just moved to.
                if (event.key === 'Enter' && target.closest('button')) event.preventDefault();
                return;
            }

            const action = quizKeyAction(
                {
                    key: event.key,
                    inTextField: !!target.closest(TEXT_FIELD),
                    onControl: !!target.closest(CONTROL),
                    overlayOpen: overlayOpen(),
                    modifiers: event.ctrlKey || event.metaKey || event.altKey || event.shiftKey,
                },
                session.getSnapshot(),
            );
            if (!action) return;
            event.preventDefault();
            run(session, action);
        };

        if (!shown) return;
        document.addEventListener('pointerdown', note, true);
        document.addEventListener('focusin', note, true);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', note, true);
            document.removeEventListener('focusin', note, true);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [session, rootRef, shown]);

    return useCallback(() => {
        const root = rootRef.current;
        if (!root || overlayOpen()) return false;
        return quizHasKeys(keyOrigin(document.activeElement, root), quizWasLast.current);
    }, [rootRef]);
}
