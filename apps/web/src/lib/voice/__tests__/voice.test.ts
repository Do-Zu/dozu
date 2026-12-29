import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appendSpoken, clock, levelOf, MAX_RECORD_SECONDS, toPcm16, VOICE_SAMPLE_RATE } from '../audio.utils';
import { MicrophoneError, type Recorder } from '../recorder';
import { createVoiceInputStore } from '../voiceInput.store';
import { createVoiceModelStore } from '../voiceModel.store';
import type { VoiceApi, VoiceStatus } from '../voice.types';

describe('the recording', () => {
    it('is sent as 16-bit PCM, mixed to one channel and cut at a minute', () => {
        const pcm = new Int16Array(toPcm16([Float32Array.from([1, -1, 0.5]), Float32Array.from([1, -1, -0.5])]));
        expect(Array.from(pcm)).toEqual([32767, -32768, 0]);
        const long = new Float32Array((MAX_RECORD_SECONDS + 1) * VOICE_SAMPLE_RATE);
        expect(toPcm16([long]).byteLength).toBe(MAX_RECORD_SECONDS * VOICE_SAMPLE_RATE * 2);
        expect(toPcm16([]).byteLength).toBe(0);
    });

    it('measures loudness, joins text and counts time', () => {
        expect(levelOf(Float32Array.from([0.5, -0.5]))).toBeCloseTo(0.5);
        expect(levelOf(new Float32Array(0))).toBe(0);
        expect(appendSpoken('', ' hello ')).toBe('hello');
        expect(appendSpoken('so ', 'hello')).toBe('so hello');
        expect(appendSpoken('so ', '  ')).toBe('so ');
        expect(clock(6)).toBe('0:06');
        expect(clock(60)).toBe('1:00');
    });
});

beforeEach(() => {
    vi.useFakeTimers();
});
afterEach(() => {
    vi.useRealTimers();
});

function microphone(options: { fail?: MicrophoneError; pcm?: number } = {}) {
    let level: (value: number) => void = () => undefined;
    const recording = { stop: vi.fn(async () => new ArrayBuffer(options.pcm ?? 32000)), cancel: vi.fn() };
    const recorder: Recorder = {
        start: vi.fn(async (onLevel) => {
            if (options.fail) throw options.fail;
            level = onLevel;
            return recording;
        }),
    };
    return { recorder, recording, hear: (value: number) => level(value) };
}

function input(options: Parameters<typeof microphone>[0] = {}, reply = { text: 'memory cells', heard: true }) {
    const mic = microphone(options);
    const transcribe = vi.fn<VoiceApi['transcribe']>(async () => reply);
    const onText = vi.fn();
    const store = createVoiceInputStore({ api: { transcribe }, recorder: mic.recorder, onText });
    return { ...mic, store, transcribe, onText };
}

describe('one recording', () => {
    it('listens, turns the speech into text for the box, and says it was not sent', async () => {
        const { store, onText, recording } = input();
        await store.start();
        expect(store.getState().phase).toBe('listening');
        await vi.advanceTimersByTimeAsync(6000);
        expect(store.getState().seconds).toBe(6);
        await store.stop();
        expect(recording.stop).toHaveBeenCalled();
        expect(onText).toHaveBeenCalledWith('memory cells');
        expect(store.getState()).toMatchObject({ phase: 'idle', notice: 'written' });
    });

    it('stops by itself at one minute', async () => {
        const { store, onText } = input();
        await store.start();
        await vi.advanceTimersByTimeAsync(61_000);
        expect(onText).toHaveBeenCalledTimes(1);
        expect(store.getState().phase).toBe('idle');
    });

    it('warns while no sound arrives, and not once it does', async () => {
        const { store, hear } = input();
        await store.start();
        await vi.advanceTimersByTimeAsync(4000);
        hear(0);
        expect(store.getState().quiet).toBe(true);
        hear(0.2);
        expect(store.getState().quiet).toBe(false);
    });

    it('says nothing was heard and leaves the box alone', async () => {
        const { store, onText } = input({}, { text: '', heard: false });
        await store.start();
        await store.stop();
        expect(onText).not.toHaveBeenCalled();
        expect(store.getState().notice).toBe('nothing');
    });

    it('does not send an empty recording', async () => {
        const { store, transcribe } = input({ pcm: 0 });
        await store.start();
        await store.stop();
        expect(transcribe).not.toHaveBeenCalled();
        expect(store.getState().notice).toBe('nothing');
    });

    it.each([
        ['denied', 'denied'],
        ['none', 'no_microphone'],
        ['failed', 'failed'],
    ] as const)('tells a microphone that is %s', async (code, notice) => {
        const { store } = input({ fail: new MicrophoneError(code) });
        await store.start();
        expect(store.getState()).toMatchObject({ phase: 'idle', notice });
    });

    it('keeps nothing of a cancelled recording or transcription', async () => {
        const { store, onText, recording, transcribe } = input();
        await store.start();
        store.cancel();
        expect(recording.cancel).toHaveBeenCalled();

        let finish: (value: { text: string; heard: boolean }) => void = () => undefined;
        transcribe.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
        await store.start();
        const stopping = store.stop();
        await vi.advanceTimersByTimeAsync(0);
        const signal = transcribe.mock.calls[0][1];
        store.cancel();
        expect(signal.aborted).toBe(true);
        finish({ text: 'late', heard: true });
        await stopping;
        expect(onText).not.toHaveBeenCalled();
        expect(store.getState()).toMatchObject({ phase: 'idle', notice: null });
    });
});

const status = (over: Partial<VoiceStatus> = {}): VoiceStatus => ({
    state: 'not_installed',
    model: { name: 'Whisper small', downloadBytes: 250e6, memoryBytes: 3e9, suggestedMemoryBytes: 8 * 2 ** 30, requiredDiskBytes: 5e8 },
    device: { totalMemoryBytes: 16 * 2 ** 30, freeDiskBytes: 100e9, processors: 8, enoughDisk: true, weak: false },
    receivedBytes: 0,
    error: null,
    speed: null,
    ...over,
});

function model(first = status()) {
    const api = {
        status: vi.fn<VoiceApi['status']>(async () => first),
        startDownload: vi.fn<VoiceApi['startDownload']>(async () => status({ state: 'downloading' })),
        cancelDownload: vi.fn<VoiceApi['cancelDownload']>(async () => status()),
        deleteModel: vi.fn<VoiceApi['deleteModel']>(async () => status()),
        speedTest: vi.fn<VoiceApi['speedTest']>(async () => ({ seconds: 4, rating: 'good' as const })),
        transcribe: vi.fn<VoiceApi['transcribe']>(),
    };
    return { api, store: createVoiceModelStore(api, 500) };
}

describe('the voice model popups', () => {
    it('asks before the first download, and records at once when the model is here', async () => {
        const first = model();
        await expect(first.store.open()).resolves.toBe(false);
        expect(first.store.getState().dialog).toBe('confirm');
        expect(first.api.startDownload).not.toHaveBeenCalled();

        const installed = model(status({ state: 'installed' }));
        await expect(installed.store.open()).resolves.toBe(true);
        expect(installed.store.getState().dialog).toBeNull();
    });

    it('follows the download to the speed test, and cannot be closed while it runs', async () => {
        const { store, api } = model();
        await store.open();
        await store.download();
        expect(store.getState().dialog).toBe('downloading');
        store.close();
        expect(store.getState().dialog).toBe('downloading');

        api.status.mockResolvedValue(status({ state: 'installed' }));
        await vi.advanceTimersByTimeAsync(500);
        await vi.advanceTimersByTimeAsync(0);
        expect(api.speedTest).toHaveBeenCalledTimes(1);
        expect(store.getState()).toMatchObject({ dialog: 'ready', status: { speed: { seconds: 4 } } });
    });

    it('cancels a download and stops asking about it', async () => {
        const { store, api } = model();
        await store.open();
        await store.download();
        await store.cancelDownload();
        expect(api.cancelDownload).toHaveBeenCalled();
        api.status.mockClear();
        await vi.advanceTimersByTimeAsync(5000);
        expect(api.status).not.toHaveBeenCalled();
        expect(store.getState().dialog).toBeNull();
    });

    it('shows a failed download, and forgets it on "Not now"', async () => {
        const { store, api } = model();
        api.startDownload.mockResolvedValueOnce(status({ state: 'failed', error: 'connection' }));
        await store.open();
        await store.download();
        expect(store.getState().dialog).toBe('failed');
        store.close();
        expect(api.cancelDownload).toHaveBeenCalled();
        expect(store.getState().dialog).toBeNull();
    });

    it('deletes only after being asked to confirm', async () => {
        const { store, api } = model(status({ state: 'installed' }));
        await store.refresh();
        store.askDelete();
        expect(api.deleteModel).not.toHaveBeenCalled();
        await store.remove();
        expect(store.getState()).toMatchObject({ dialog: null, status: { state: 'not_installed' } });
    });

    it('says so when the Local Service does not answer', async () => {
        const { store, api } = model();
        api.status.mockRejectedValueOnce(new Error('down'));
        await expect(store.open()).resolves.toBe(false);
        expect(store.getState()).toMatchObject({ unreachable: true, dialog: null });
    });
});
