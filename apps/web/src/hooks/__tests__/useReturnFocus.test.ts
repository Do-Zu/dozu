import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useReturnFocus } from '../useReturnFocus';

const element = () => ({ isConnected: true, focus: vi.fn() });

/** The handlers a dialog would be given, with `opener` focused as it opens. */
const openedFrom = (opener: ReturnType<typeof element>, findFallback?: () => HTMLElement | null) => {
    let handlers: ReturnType<typeof useReturnFocus> | undefined;
    const Dialog = () => {
        handlers = useReturnFocus(findFallback);
        return null;
    };
    renderToStaticMarkup(createElement(Dialog));
    if (!handlers) throw new Error('The hook did not run');

    vi.stubGlobal('document', { activeElement: opener });
    handlers.onOpenAutoFocus({ currentTarget: null, preventDefault: vi.fn() } as unknown as Event);
    return handlers;
};

const closeEvent = () => ({ preventDefault: vi.fn() }) as unknown as Event;

describe('returning the focus when a dialog closes', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('goes back to what had it when the dialog opened', () => {
        const opener = element();
        const fallback = element();

        openedFrom(opener, () => fallback as unknown as HTMLElement).onCloseAutoFocus(closeEvent());

        expect(opener.focus).toHaveBeenCalled();
        expect(fallback.focus).not.toHaveBeenCalled();
    });

    it('goes to the fallback when the opener has left the page', () => {
        const opener = element();
        const fallback = element();
        const dialog = openedFrom(opener, () => fallback as unknown as HTMLElement);

        opener.isConnected = false;
        dialog.onCloseAutoFocus(closeEvent());

        expect(fallback.focus).toHaveBeenCalled();
        expect(opener.focus).not.toHaveBeenCalled();
    });

    it('leaves the choice to the dialog when there is nowhere to go', () => {
        const opener = element();
        const dialog = openedFrom(opener);
        const event = closeEvent();

        opener.isConnected = false;
        dialog.onCloseAutoFocus(event);

        expect(event.preventDefault).not.toHaveBeenCalled();
    });
});
