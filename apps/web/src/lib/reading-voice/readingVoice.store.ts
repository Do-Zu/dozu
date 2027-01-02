/**
 * The reading voice as the screens show it: whether it is here, the popups (confirm, download, failure, choosing a voice,
 * deleting), the note that says it is ready, and the speed test. The download itself runs in the Local Service and goes on when
 * the popup or the page is closed; a page opened meanwhile finds it by asking.
 */
import type { ReadingApi, ReadingStatus } from './reading.types';

export type ReadingDialog = 'confirm' | 'downloading' | 'failed' | 'ready' | 'delete';

export interface ReadingState {
    status: ReadingStatus | null;
    dialog: ReadingDialog | null;
    busy: boolean;
    /** The Local Service did not answer. */
    unreachable: boolean;
    /** The voice came while the popup was closed: the note that offers to choose a voice is shown. */
    note: boolean;
    /** The speed test is running (the popup that says the voice is ready shows it). */
    testing: boolean;
}

export const POLL_MS = 500;
/** How long the note that the voice is ready stays. */
export const NOTE_MS = 15_000;

export const percentOf = (status: ReadingStatus | null): number =>
    status && status.model.downloadBytes > 0 ? Math.min(100, Math.floor((status.receivedBytes / status.model.downloadBytes) * 100)) : 0;

export function createReadingStore(api: Omit<ReadingApi, 'speech'>, options: { pollMs?: number; noteMs?: number } = {}) {
    const pollMs = options.pollMs ?? POLL_MS;
    const noteMs = options.noteMs ?? NOTE_MS;
    let state: ReadingState = { status: null, dialog: null, busy: false, unreachable: false, note: false, testing: false };
    const listeners = new Set<() => void>();
    let poller: ReturnType<typeof setTimeout> | null = null;
    let noteTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const update = (patch: Partial<ReadingState>) => {
        if (disposed) return;
        state = { ...state, ...patch };
        listeners.forEach((listener) => listener());
    };

    const stopPolling = () => {
        if (poller) clearTimeout(poller);
        poller = null;
    };

    const hideNote = () => {
        if (noteTimer) clearTimeout(noteTimer);
        noteTimer = null;
        if (state.note) update({ note: false });
    };

    /** One call to the Local Service; `null` when it did not answer. */
    async function call<T>(work: () => Promise<T>): Promise<T | null> {
        update({ busy: true, unreachable: false });
        try {
            const result = await work();
            update({ busy: false });
            return result;
        } catch {
            update({ busy: false, unreachable: true });
            return null;
        }
    }

    async function testSpeed(): Promise<void> {
        update({ testing: true });
        const speed = await call(() => api.speedTest());
        const status = (await call(() => api.status())) ?? state.status;
        // a test that failed leaves the voice there, with no number to show
        update({ status: status && speed ? { ...status, speed } : status, testing: false });
    }

    /** Asks again in a moment, for as long as a download is under way, whether its popup is open or not. */
    const watch = () => {
        stopPolling();
        poller = setTimeout(() => void poll(), pollMs);
    };

    /** What a status asks for. Only a download that was seen under way is announced: one that ended before the page opened is not news. */
    function apply(status: ReadingStatus): void {
        const watched = state.status?.state === 'downloading';
        update({ status });
        if (status.state === 'downloading') {
            watch();
        } else if (status.state === 'failed') {
            if (watched) update({ dialog: 'failed', note: false });
        } else if (status.state === 'installed') {
            stopPolling();
            if (!watched) return;
            // the voice is there: with the popup open it goes on to choosing, with the popup closed a note says so
            if (state.dialog === 'downloading') update({ dialog: 'ready' });
            else if (state.dialog === null) {
                update({ note: true });
                if (noteTimer) clearTimeout(noteTimer);
                noteTimer = setTimeout(hideNote, noteMs);
            }
            void testSpeed();
        } else {
            stopPolling();
            if (state.dialog === 'downloading') update({ dialog: null });
        }
    }

    async function poll(): Promise<void> {
        poller = null;
        if (disposed) return;
        try {
            const status = await api.status();
            if (!disposed) apply(status);
        } catch {
            // the Local Service is busy or restarting: ask again
            if (!disposed) watch();
        }
    }

    return {
        getState: () => state,
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => void listeners.delete(listener);
        },

        /** When a page opens: what the Local Service says. A download that is under way is followed from here, with no popup. */
        async refresh(): Promise<ReadingStatus | null> {
            const status = await call(() => api.status());
            if (!status) return null;
            apply(status);
            return status;
        },

        /** "Get a voice", the percent on the button, or "Choose a voice": the popup that fits. */
        async open(): Promise<void> {
            if (state.busy) return;
            const status = await call(() => api.status());
            if (!status) return;
            hideNote();
            update({ status });
            if (status.state === 'installed') {
                update({ dialog: 'ready' });
                if (!status.speed) void testSpeed();
            } else if (status.state === 'not_installed') update({ dialog: 'confirm' });
            else if (status.state === 'downloading') {
                update({ dialog: 'downloading' });
                watch();
            } else update({ dialog: 'failed' });
        },

        /** "Download", "Download anyway" and "Try again". */
        async download(): Promise<void> {
            if (state.busy) return;
            const status = await call(() => api.startDownload());
            if (status) {
                update({ status });
                if (status.state === 'downloading') {
                    update({ dialog: 'downloading' });
                    watch();
                } else if (status.state === 'installed') {
                    update({ dialog: 'ready' });
                    void testSpeed();
                } else if (status.state === 'failed') update({ dialog: 'failed' });
            } else {
                // refused: most likely the disk filled up meanwhile, which the popup then shows
                const now = await api.status().catch(() => null);
                if (now) update({ status: now, unreachable: false });
            }
        },

        async cancelDownload(): Promise<void> {
            stopPolling();
            const status = await call(() => api.cancelDownload());
            if (!status) {
                // it did not get through: the popup stays, says so, and the download is watched again
                watch();
                return;
            }
            update({ status, dialog: null });
        },

        /** The note's "Choose a voice". */
        chooseVoice(): void {
            hideNote();
            update({ dialog: 'ready' });
            if (state.status && !state.status.speed && !state.testing) void testSpeed();
        },

        testSpeed,

        askDelete(): void {
            update({ dialog: 'delete' });
        },

        async remove(): Promise<void> {
            stopPolling();
            hideNote();
            const status = await call(() => api.deleteModel());
            // it did not get through: the popup stays and says so
            if (!status) return;
            update({ status, dialog: null });
        },

        /**
         * "Not now", "Keep watching", "Done", "Keep it". A download goes on when its popup is closed. A failure is forgotten, so
         * the next press asks again from the start.
         */
        close(): void {
            if (state.dialog === 'failed') void api.cancelDownload().then((status) => update({ status })).catch(() => undefined);
            update({ dialog: null, unreachable: false });
        },

        dispose(): void {
            disposed = true;
            stopPolling();
            if (noteTimer) clearTimeout(noteTimer);
        },
        /** React mounts effects twice in development. */
        revive(): void {
            disposed = false;
            if (state.status?.state === 'downloading' && !poller) watch();
        },
    };
}

export type ReadingStore = ReturnType<typeof createReadingStore>;
