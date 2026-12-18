/**
 * The "leave this page while a generation is streaming" warning in the Desktop App.
 *
 * The web page cancels `beforeunload` while a generation streams (a v4 stream is not kept, so leaving loses the unsaved
 * result). Electron then blocks the unload silently: closing the window does nothing, because the Main process never
 * answers `will-prevent-unload`. This module is that answer: ask the Learner with a native dialog, then either keep
 * the page (stay) or let the unload go on (leave).
 */

export interface LeaveDialogText {
    title: string;
    message: string;
    detail: string;
    stay: string;
    leave: string;
}

const TEXT: Record<string, LeaveDialogText> = {
    en: {
        title: 'Dozu',
        message: 'Leave while Dozu is generating?',
        detail: 'The result is not saved yet. If you leave now, it is lost.',
        stay: 'Stay',
        leave: 'Leave',
    },
    vi: {
        title: 'Dozu',
        message: 'Rời đi khi Dozu đang tạo nội dung?',
        detail: 'Kết quả chưa được lưu. Nếu rời đi bây giờ, kết quả sẽ mất.',
        stay: 'Ở lại',
        leave: 'Rời đi',
    },
};

/** Falls back to English for a locale without its own text. */
export function leaveDialogText(locale: string): LeaveDialogText {
    return TEXT[locale] ?? TEXT.en;
}

/** The slice of Electron's `dialog.showMessageBoxSync` options this module uses. */
export interface LeaveDialogOptions {
    type: 'warning';
    title: string;
    message: string;
    detail: string;
    buttons: [string, string];
    defaultId: 0;
    cancelId: 0;
    noLink: true;
}

/** Stay is first, the default button and what Esc / closing the dialog picks, so a stray key never loses the result. */
export function leaveDialogOptions(locale: string): LeaveDialogOptions {
    const t = leaveDialogText(locale);
    return {
        type: 'warning',
        title: t.title,
        message: t.message,
        detail: t.detail,
        buttons: [t.stay, t.leave],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
    };
}

const LEAVE = 1;

export interface LeaveGuardDeps {
    getLocale: () => string;
    /** Blocks until the Learner picks a button; returns its index (`dialog.showMessageBoxSync`). */
    showMessageBox: (options: LeaveDialogOptions) => number;
    /** The Learner chose to stay: whatever asked to close (a quit, a reload) is cancelled. */
    onStay?: () => void;
}

/**
 * Handler for `webContents.on('will-prevent-unload')`. Leave -> `event.preventDefault()`, which ignores the page's
 * `beforeunload` and lets the unload (close, reload, navigation) go on. Stay -> leave the event alone, so the page keeps
 * the unload blocked. A dialog that throws counts as stay: never lose a result because of a broken dialog.
 */
export function createLeaveGuard(deps: LeaveGuardDeps): (event: { preventDefault: () => void }) => void {
    return (event) => {
        let choice = 0;
        try {
            choice = deps.showMessageBox(leaveDialogOptions(deps.getLocale()));
        } catch {
            choice = 0;
        }
        if (choice === LEAVE) {
            event.preventDefault();
            return;
        }
        deps.onStay?.();
    };
}
