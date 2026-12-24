/** Where the focus goes on the AI Providers page when the button that had it is gone. */

/** A connection's "Manage" button, on the "In use" card or in its row, wherever it is now. */
export const findManageButton = (connectionId: string): HTMLElement | null =>
    document.querySelector<HTMLElement>(`[data-manage-connection="${connectionId}"]`);

/** Always there, so the focus has somewhere to go once a connection is removed. */
export const findPageHeading = (): HTMLElement | null =>
    document.querySelector<HTMLElement>('[data-providers-heading]');
