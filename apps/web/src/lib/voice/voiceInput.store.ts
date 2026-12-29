/**
 * One box's recording: listening, turning speech into text, and what there is to say afterwards. The model and its
 * download are voiceModel.store's business.
 */
import { MAX_RECORD_SECONDS, QUIET_AFTER_SECONDS, QUIET_LEVEL } from './audio.utils';
import { MicrophoneError, Recorder, Recording } from './recorder';
import type { VoiceApi } from './voice.types';

export type VoiceNotice = 'written' | 'nothing' | 'denied' | 'no_microphone' | 'failed';

export interface VoiceInputState {
    phase: 'idle' | 'starting' | 'listening' | 'transcribing';
    seconds: number;
    /** The latest levels, oldest first: what the bars draw. */
    levels: number[];
    /** No sound has arrived for a few seconds. */
    quiet: boolean;
    notice: VoiceNotice | null;
}

export interface VoiceInputConfig {
    api: Pick<VoiceApi, 'transcribe'>;
    recorder: Recorder;
    /** The spoken text, for the box. Nothing is sent. */
    onText: (text: string) => void;
}

export const LEVEL_BARS = 18;
const IDLE: VoiceInputState = { phase: 'idle', seconds: 0, levels: [], quiet: false, notice: null };

export function createVoiceInputStore(config: VoiceInputConfig) {
    let state = IDLE;
    const listeners = new Set<() => void>();
    let recording: Recording | null = null;
    let request: AbortController | null = null;
    let ticker: ReturnType<typeof setInterval> | null = null;
    /** Counts the runs, so that what a cancelled one brings back late is ignored. */
    let run = 0;
    let heardAt = 0;

    const update = (patch: Partial<VoiceInputState>) => {
        state = { ...state, ...patch };
        listeners.forEach((listener) => listener());
    };

    const stopTicking = () => {
        if (ticker) clearInterval(ticker);
        ticker = null;
    };

    function cancel(): void {
        run++;
        stopTicking();
        recording?.cancel();
        recording = null;
        request?.abort();
        request = null;
        if (state.phase !== 'idle') update(IDLE);
    }

    async function start(): Promise<void> {
        if (state.phase !== 'idle') return;
        const mine = ++run;
        update({ ...IDLE, phase: 'starting' });
        let started: Recording;
        try {
            started = await config.recorder.start((level) => {
                if (run !== mine || state.phase !== 'listening') return;
                if (level >= QUIET_LEVEL) heardAt = state.seconds;
                update({
                    levels: [...state.levels, level].slice(-LEVEL_BARS),
                    quiet: state.seconds - heardAt >= QUIET_AFTER_SECONDS,
                });
            });
        } catch (error) {
            if (run !== mine) return;
            const code = error instanceof MicrophoneError ? error.code : 'failed';
            update({ ...IDLE, notice: code === 'denied' ? 'denied' : code === 'none' ? 'no_microphone' : 'failed' });
            return;
        }
        if (run !== mine) {
            started.cancel();
            return;
        }
        recording = started;
        heardAt = 0;
        const from = Date.now();
        update({ phase: 'listening' });
        ticker = setInterval(() => {
            const seconds = Math.floor((Date.now() - from) / 1000);
            if (seconds !== state.seconds) update({ seconds: Math.min(seconds, MAX_RECORD_SECONDS) });
            if (seconds >= MAX_RECORD_SECONDS) void stop();
        }, 200);
    }

    async function stop(): Promise<void> {
        const current = recording;
        if (!current || state.phase !== 'listening') return;
        const mine = run;
        recording = null;
        stopTicking();
        update({ phase: 'transcribing', quiet: false });
        const abort = new AbortController();
        request = abort;
        try {
            const pcm = await current.stop();
            if (run !== mine) return;
            const result = pcm.byteLength ? await config.api.transcribe(pcm, abort.signal) : { text: '', heard: false };
            if (run !== mine) return;
            request = null;
            if (result.heard && result.text) config.onText(result.text);
            update({ ...IDLE, notice: result.heard && result.text ? 'written' : 'nothing' });
        } catch {
            if (run !== mine) return;
            request = null;
            update({ ...IDLE, notice: 'failed' });
        }
    }

    return {
        getState: () => state,
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => void listeners.delete(listener);
        },
        start,
        stop,
        cancel,
        clearNotice(): void {
            if (state.notice) update({ notice: null });
        },
    };
}

export type VoiceInputStore = ReturnType<typeof createVoiceInputStore>;
