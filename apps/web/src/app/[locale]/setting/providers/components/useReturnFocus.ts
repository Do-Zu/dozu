import { useRef } from 'react';

/**
 * For a dialog opened from state, with no trigger element: Radix would drop the focus on the page when it closes.
 * Spread the result on its content to give the focus back to whatever had it when the dialog opened.
 */
export const useReturnFocus = () => {
    const openerRef = useRef<HTMLElement | null>(null);

    return {
        onOpenAutoFocus: () => {
            openerRef.current = document.activeElement as HTMLElement | null;
        },
        onCloseAutoFocus: (event: Event) => {
            event.preventDefault();
            openerRef.current?.focus();
        },
    };
};
