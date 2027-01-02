import { DEFAULT_VOICE, VOICE_IDS, type VoiceId } from './reading.types';

/** Kept next to the mute key of the player (`dozu.whiteboard.voiceMuted`). */
export const CHOICE_KEY = 'dozu.whiteboard.readingVoice';

type Store = Partial<Pick<Storage, 'getItem' | 'setItem'>>;

const storage = (): Storage | undefined => {
    try {
        return typeof window === 'undefined' ? undefined : window.localStorage;
    } catch {
        return undefined;
    }
};

const isVoice = (value: unknown): value is VoiceId => (VOICE_IDS as readonly unknown[]).includes(value);

/** The voice the Learner chose, or the default: Female 1. Nothing stored, or anything else stored, is the default. */
export const readChoice = (from: Store | undefined = storage()): VoiceId => {
    try {
        const value = from?.getItem?.(CHOICE_KEY);
        return isVoice(value) ? value : DEFAULT_VOICE;
    } catch {
        return DEFAULT_VOICE;
    }
};

export const writeChoice = (to: Store | undefined, voice: VoiceId): void => {
    try {
        to?.setItem?.(CHOICE_KEY, voice);
    } catch {
        // a full or blocked storage only means the choice is not kept
    }
};

let chosen: VoiceId | undefined;
const listeners = new Set<() => void>();

/**
 * The voice as the screens of this page see it: it is read from the storage once, and changes at once for all of them even when
 * the storage is blocked (the choice is then kept only until the page is left).
 */
export const voiceChoice = {
    get(): VoiceId {
        return (chosen ??= readChoice());
    },
    set(voice: VoiceId): void {
        chosen = voice;
        writeChoice(storage(), voice);
        listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void): () => void {
        listeners.add(listener);
        return () => void listeners.delete(listener);
    },
    /** For tests: forget what was read. */
    reset(): void {
        chosen = undefined;
    },
};
