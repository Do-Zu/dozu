/**
 * The voice model as the screens show it: whether it is here, the confirmation before the download, the download, the
 * speed test and deleting it. The download itself runs in the Local Service and goes on if the page is left.
 */
import type { VoiceApi, VoiceStatus } from './voice.types';

export type VoiceDialog = 'confirm' | 'downloading' | 'failed' | 'testing' | 'ready' | 'delete';

export interface VoiceModelState {
    status: VoiceStatus | null;
    dialog: VoiceDialog | null;
    busy: boolean;
    /** The Local Service did not answer. */
    unreachable: boolean;
}

export const POLL_MS = 500;

export function createVoiceModelStore(api: VoiceApi, pollMs = POLL_MS) {
    let state: VoiceModelState = { status: null, dialog: null, busy: false, unreachable: false };
    const listeners = new Set<() => void>();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const update = (patch: Partial<VoiceModelState>) => {
        if (disposed) return;
        state = { ...state, ...patch };
        listeners.forEach((listener) => listener());
    };

    const stopPolling = () => {
        if (timer) clearTimeout(timer);
        timer = null;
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
        update({ dialog: 'testing' });
        const speed = await call(() => api.speedTest());
        const status = (await call(() => api.status())) ?? state.status;
        // a test that failed leaves the model there, with no number to show
        update({ status: status && speed ? { ...status, speed } : status, dialog: 'ready' });
    }

    /** What the status asks for while a download is under way or has just ended. */
    function follow(status: VoiceStatus): void {
        update({ status });
        if (status.state === 'downloading') {
            update({ dialog: 'downloading' });
            stopPolling();
            timer = setTimeout(() => void poll(), pollMs);
        } else if (status.state === 'failed') update({ dialog: 'failed' });
        else if (status.state === 'installed') void testSpeed();
        else update({ dialog: null });
    }

    async function poll(): Promise<void> {
        try {
            const status = await api.status();
            if (state.dialog === 'downloading' && !disposed) follow(status);
        } catch {
            // the Local Service is busy or restarting: ask again
            if (!disposed && state.dialog === 'downloading') timer = setTimeout(() => void poll(), pollMs);
        }
    }

    return {
        getState: () => state,
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => void listeners.delete(listener);
        },

        async refresh(): Promise<VoiceStatus | null> {
            const status = await call(() => api.status());
            if (status) update({ status });
            return status;
        },

        /**
         * The microphone, or "Download" in Settings, was pressed. True when the model is here and recording can start;
         * otherwise the popup that fits is shown.
         */
        async open(): Promise<boolean> {
            if (state.busy) return false;
            const status = await call(() => api.status());
            if (!status) return false;
            if (status.state === 'installed') {
                update({ status });
                return true;
            }
            if (status.state === 'not_installed') update({ status, dialog: 'confirm' });
            else follow(status);
            return false;
        },

        /** "Download", "Download anyway" and "Try again". */
        async download(): Promise<void> {
            if (state.busy) return;
            const status = await call(() => api.startDownload());
            if (status) follow(status);
            else {
                // refused: most likely the disk filled up meanwhile, which the popup then shows
                const now = await api.status().catch(() => null);
                if (now) update({ status: now, unreachable: false });
            }
        },

        async cancelDownload(): Promise<void> {
            stopPolling();
            const status = await call(() => api.cancelDownload());
            update({ status: status ?? state.status, dialog: null });
        },

        testSpeed,

        askDelete(): void {
            update({ dialog: 'delete' });
        },

        async remove(): Promise<void> {
            const status = await call(() => api.deleteModel());
            update({ status: status ?? state.status, dialog: null });
        },

        /** "Not now", "Done", "Keep it". A running download is cancelled, not hidden. */
        close(): void {
            if (state.dialog === 'downloading') return;
            // a failure is forgotten, so the next press asks again from the start
            if (state.dialog === 'failed') void api.cancelDownload().then((status) => update({ status })).catch(() => undefined);
            update({ dialog: null, unreachable: false });
        },

        dispose(): void {
            disposed = true;
            stopPolling();
        },
        /** React mounts effects twice in development. */
        revive(): void {
            disposed = false;
        },
    };
}

export type VoiceModelStore = ReturnType<typeof createVoiceModelStore>;
