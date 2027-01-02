import type { VoiceSpeed, VoiceStatus } from '@/lib/voice/voice.types';

/** What the Local Service says about the reading voice: the same shape as voice input (apps/api/src/reading-voice). */
export type ReadingStatus = VoiceStatus;
export type ReadingSpeed = VoiceSpeed;

/** The four voices of the model. The Learner sees them as Female 1, Female 2, Male 1 and Male 2. */
export const VOICE_IDS = ['F1', 'F2', 'M1', 'M2'] as const;
export type VoiceId = (typeof VOICE_IDS)[number];
export const DEFAULT_VOICE: VoiceId = 'F1';

export type SpeechLanguage = 'en' | 'vi';

export interface SpeechRequest {
    text: string;
    language: SpeechLanguage;
    voice: VoiceId;
    /** `now`: a sentence that waits to be told. `ahead`: one that is made early, and is served after any `now`. */
    priority: 'now' | 'ahead';
}

export interface SpeechReply {
    /** 16-bit mono PCM in a WAV file, as the Local Service made it. */
    wav: ArrayBuffer;
    /** For each word of the request (split on white space), how many letters were spoken for it: a number spelled out counts them all. */
    weights: number[];
}

/** Why the Local Service could not make a sentence. */
export type SpeechFailure = 'not_installed' | 'cancelled' | 'failed';

export class SpeechError extends Error {
    constructor(
        public readonly failure: SpeechFailure,
        message: string,
    ) {
        super(message);
        this.name = 'SpeechError';
    }
}

export interface ReadingApi {
    status(): Promise<ReadingStatus>;
    startDownload(): Promise<ReadingStatus>;
    cancelDownload(): Promise<ReadingStatus>;
    deleteModel(): Promise<ReadingStatus>;
    speedTest(): Promise<ReadingSpeed>;
    /** Asks the Local Service to load the model now, so the first sentence does not wait for it. Never throws. */
    load(): Promise<void>;
    speech(request: SpeechRequest, signal: AbortSignal): Promise<SpeechReply>;
}

/** What of an `HTMLAudioElement` the player uses, so tests need no browser. */
export interface Sound {
    /** Seconds. */
    currentTime: number;
    playbackRate: number;
    play(): Promise<void>;
    pause(): void;
    onended: (() => void) | null;
    onerror: (() => void) | null;
    /** Frees what the sound holds. The sound is not used again. */
    release(): void;
}

/** A sentence that has been made: how long it is, how its words share that time, and a way to play it. */
export interface Clip {
    seconds: number;
    weights: number[];
    open(): Sound;
    release(): void;
}
