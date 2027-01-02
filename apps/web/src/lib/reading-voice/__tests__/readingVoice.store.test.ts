import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReadingStatus } from '../reading.types';
import { createReadingStore, NOTE_MS, percentOf, POLL_MS } from '../readingVoice.store';

const status = (patch: Partial<ReadingStatus> = {}): ReadingStatus => ({
    state: 'not_installed',
    model: { name: 'Supertonic 3', downloadBytes: 400e6, memoryBytes: 600e6, suggestedMemoryBytes: 8 * 2 ** 30, requiredDiskBytes: 700e6 },
    device: { totalMemoryBytes: 32 * 2 ** 30, freeDiskBytes: 120e9, processors: 16, enoughDisk: true, weak: false },
    receivedBytes: 0,
    error: null,
    speed: null,
    ...patch,
});

/** A Local Service whose answers the test sets. */
const setup = (first: ReadingStatus = status()) => {
    let now = first;
    const api = {
        status: vi.fn(async () => now),
        startDownload: vi.fn(async () => (now = status({ state: 'downloading', receivedBytes: 0 }))),
        cancelDownload: vi.fn(async () => (now = status())),
        deleteModel: vi.fn(async () => (now = status())),
        speedTest: vi.fn(async () => ({ seconds: 2, rating: 'good' as const })),
        load: vi.fn(async () => undefined),
    };
    const store = createReadingStore(api);
    return { api, store, set: (s: ReadingStatus) => (now = s) };
};

const settle = async (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the percent of a download', () => {
    it('is what arrived of the size, whole and never above 100', () => {
        expect(percentOf(status({ receivedBytes: 168e6 }))).toBe(42);
        expect(percentOf(status({ receivedBytes: 999e6 }))).toBe(100);
        expect(percentOf(null)).toBe(0);
    });
});

describe('getting the voice', () => {
    it('asks first: the confirmation shows what this computer has', async () => {
        const { store } = setup();
        await store.open();
        expect(store.getState().dialog).toBe('confirm');
        expect(store.getState().status?.device.freeDiskBytes).toBe(120e9);
    });

    it('downloads, and with the popup open goes on to choosing a voice, with its speed tested', async () => {
        const { store, set } = setup();
        await store.open();
        await store.download();
        expect(store.getState().dialog).toBe('downloading');
        set(status({ state: 'downloading', receivedBytes: 168e6 }));
        await settle(POLL_MS);
        expect(percentOf(store.getState().status)).toBe(42);
        expect(store.getState().dialog).toBe('downloading');
        set(status({ state: 'installed' }));
        await settle(POLL_MS);
        expect(store.getState().dialog).toBe('ready');
        expect(store.getState().note).toBe(false);
        await settle(0);
        expect(store.getState().status?.speed).toEqual({ seconds: 2, rating: 'good' });
        expect(store.getState().testing).toBe(false);
    });

    it('keeps downloading when the popup is closed ("Keep watching"), and then says the voice is ready with a note', async () => {
        const { store, set, api } = setup();
        await store.open();
        await store.download();
        store.close();
        expect(store.getState().dialog).toBeNull();
        expect(api.cancelDownload).not.toHaveBeenCalled();
        set(status({ state: 'downloading', receivedBytes: 200e6 }));
        await settle(POLL_MS);
        expect(percentOf(store.getState().status)).toBe(50);
        set(status({ state: 'installed' }));
        await settle(POLL_MS);
        expect(store.getState().dialog).toBeNull();
        expect(store.getState().note).toBe(true);
        await settle(NOTE_MS);
        expect(store.getState().note).toBe(false);
    });

    it('opens the choice from the note, and the note goes away', async () => {
        const { store, set } = setup();
        await store.open();
        await store.download();
        store.close();
        set(status({ state: 'installed' }));
        await settle(POLL_MS);
        store.chooseVoice();
        expect(store.getState().dialog).toBe('ready');
        expect(store.getState().note).toBe(false);
    });

    it('cancels what was downloaded when the Learner says cancel', async () => {
        const { store, api } = setup();
        await store.open();
        await store.download();
        await store.cancelDownload();
        expect(api.cancelDownload).toHaveBeenCalledTimes(1);
        expect(store.getState().dialog).toBeNull();
        expect(store.getState().status?.state).toBe('not_installed');
        // nothing goes on asking
        const calls = api.status.mock.calls.length;
        await settle(POLL_MS * 4);
        expect(api.status.mock.calls.length).toBe(calls);
    });

    it('says when the download did not finish, and forgets the failure when it is closed', async () => {
        const { store, set, api } = setup();
        await store.open();
        await store.download();
        set(status({ state: 'failed', error: 'connection', receivedBytes: 168e6 }));
        await settle(POLL_MS);
        expect(store.getState().dialog).toBe('failed');
        store.close();
        expect(api.cancelDownload).toHaveBeenCalledTimes(1);
        expect(store.getState().dialog).toBeNull();
    });

    it('says so even when the popup was closed while it failed', async () => {
        const { store, set } = setup();
        await store.open();
        await store.download();
        store.close();
        set(status({ state: 'failed', error: 'no_space', receivedBytes: 1e6 }));
        await settle(POLL_MS);
        expect(store.getState().dialog).toBe('failed');
    });

    it('is asked again after a failure', async () => {
        const { store, set, api } = setup();
        await store.open();
        await store.download();
        set(status({ state: 'failed', error: 'connection' }));
        await settle(POLL_MS);
        await store.download();
        expect(api.startDownload).toHaveBeenCalledTimes(2);
        expect(store.getState().dialog).toBe('downloading');
    });

    it('goes on asking when the Local Service is busy for a moment', async () => {
        const { store, set, api } = setup();
        await store.open();
        await store.download();
        api.status.mockRejectedValueOnce(new Error('busy'));
        await settle(POLL_MS);
        set(status({ state: 'installed' }));
        await settle(POLL_MS);
        expect(store.getState().dialog).toBe('ready');
    });

    it('says when the Local Service does not answer, and is not stuck', async () => {
        const { store, api } = setup();
        api.status.mockRejectedValueOnce(new Error('down'));
        await store.open();
        expect(store.getState().unreachable).toBe(true);
        expect(store.getState().dialog).toBeNull();
        await store.open();
        expect(store.getState().unreachable).toBe(false);
        expect(store.getState().dialog).toBe('confirm');
    });

    it('is not refused quietly: a download the Local Service refuses shows what it says now', async () => {
        const { store, api } = setup();
        await store.open();
        api.startDownload.mockRejectedValueOnce(new Error('no space'));
        api.status.mockResolvedValueOnce(status({ device: { ...status().device, freeDiskBytes: 100e6, enoughDisk: false } }));
        await store.download();
        expect(store.getState().status?.device.enoughDisk).toBe(false);
    });
});

describe('a page that opens while a download is under way', () => {
    it('shows its percent with no popup, and follows it to the end with a note', async () => {
        const { store, set } = setup(status({ state: 'downloading', receivedBytes: 100e6 }));
        await store.refresh();
        expect(percentOf(store.getState().status)).toBe(25);
        expect(store.getState().dialog).toBeNull();
        set(status({ state: 'downloading', receivedBytes: 300e6 }));
        await settle(POLL_MS);
        expect(percentOf(store.getState().status)).toBe(75);
        set(status({ state: 'installed' }));
        await settle(POLL_MS);
        expect(store.getState().note).toBe(true);
    });

    it('announces nothing for a voice that was there already, or a download that failed before', async () => {
        const a = setup(status({ state: 'installed' }));
        await a.store.refresh();
        expect(a.store.getState()).toMatchObject({ note: false, dialog: null });
        const b = setup(status({ state: 'failed', error: 'corrupt' }));
        await b.store.refresh();
        expect(b.store.getState().dialog).toBeNull();
    });

    it('opens the popup that fits when the button is pressed', async () => {
        const { store } = setup(status({ state: 'downloading', receivedBytes: 100e6 }));
        await store.refresh();
        await store.open();
        expect(store.getState().dialog).toBe('downloading');
    });

    it('stops asking when it is closed', async () => {
        const { store, api } = setup(status({ state: 'downloading', receivedBytes: 100e6 }));
        await store.refresh();
        store.dispose();
        const calls = api.status.mock.calls.length;
        await settle(POLL_MS * 4);
        expect(api.status.mock.calls.length).toBe(calls);
        store.revive();
        await settle(POLL_MS);
        expect(api.status.mock.calls.length).toBeGreaterThan(calls);
        store.dispose();
    });
});

describe('the voice that is there', () => {
    it('opens the choice, with the speed tested when it was not yet', async () => {
        const { store, api } = setup(status({ state: 'installed' }));
        await store.open();
        expect(store.getState().dialog).toBe('ready');
        await settle(0);
        expect(api.speedTest).toHaveBeenCalledTimes(1);
        expect(store.getState().status?.speed?.rating).toBe('good');
    });

    it('does not test the speed again when it is known', async () => {
        const { store, api } = setup(status({ state: 'installed', speed: { seconds: 3, rating: 'fair' } }));
        await store.open();
        await settle(0);
        expect(api.speedTest).not.toHaveBeenCalled();
    });

    it('is deleted after asking, and the Learner can keep it', async () => {
        const { store, api } = setup(status({ state: 'installed', speed: { seconds: 3, rating: 'fair' } }));
        await store.refresh();
        store.askDelete();
        expect(store.getState().dialog).toBe('delete');
        store.close();
        expect(api.deleteModel).not.toHaveBeenCalled();
        store.askDelete();
        await store.remove();
        expect(api.deleteModel).toHaveBeenCalledTimes(1);
        expect(store.getState().dialog).toBeNull();
        expect(store.getState().status?.state).toBe('not_installed');
    });

    it('keeps the popup open and says the service did not answer when the delete failed', async () => {
        const { store, api } = setup(status({ state: 'installed' }));
        await store.refresh();
        store.askDelete();
        api.deleteModel.mockRejectedValueOnce(new Error('no'));
        await store.remove();
        expect(store.getState().dialog).toBe('delete');
        expect(store.getState().unreachable).toBe(true);
        expect(store.getState().status?.state).toBe('installed');
        // and it may be tried again
        await store.remove();
        expect(store.getState().dialog).toBeNull();
        expect(store.getState().unreachable).toBe(false);
    });

    it('keeps the download popup open, and goes on watching, when cancelling did not get through', async () => {
        const { store, api, set } = setup();
        await store.open();
        await store.download();
        api.cancelDownload.mockRejectedValueOnce(new Error('no'));
        await store.cancelDownload();
        expect(store.getState().dialog).toBe('downloading');
        expect(store.getState().unreachable).toBe(true);
        set(status({ state: 'downloading', receivedBytes: 200e6 }));
        await settle(POLL_MS);
        expect(percentOf(store.getState().status)).toBe(50);
    });

    it('leaves no speed when the test failed', async () => {
        const { store, api } = setup(status({ state: 'installed' }));
        api.speedTest.mockRejectedValueOnce(new Error('no'));
        await store.open();
        await settle(0);
        expect(store.getState().status?.speed).toBeNull();
        expect(store.getState().testing).toBe(false);
    });
});
