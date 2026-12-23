import { useRef } from 'react';

/**
 * For a dialog opened from state, with no trigger element: Radix would drop the focus on the page when it closes.
 * Spread the result on its content to give the focus back to whatever had it when the dialog opened, or, if that
 * has left the page by then, to what `findFallback` names. An element marked `data-autofocus` takes the focus on
 * opening; `autoFocus` would move it before the opener is remembered.
 */
export const useReturnFocus = (findFallback?: () => HTMLElement | null) => {
    const openerRef = useRef<HTMLElement | null>(null);

    return {
        onOpenAutoFocus: (event: Event) => {
            openerRef.current = document.activeElement as HTMLElement | null;
            const wanted = (event.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>('[data-autofocus]');
            if (wanted) {
                event.preventDefault();
                wanted.focus();
            }
        },
        onCloseAutoFocus: (event: Event) => {
            const target = openerRef.current?.isConnected ? openerRef.current : findFallback?.();
            if (!target) return;
            event.preventDefault();
            target.focus();
        },
    };
};
