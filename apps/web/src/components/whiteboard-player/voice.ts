import type { Phase } from './engine';
/**
 * Which Windows voice reads the sentences, and whether the learner has muted it. The voice is one already installed in
 * Windows (the browser's `speechSynthesis`): nothing is downloaded and no text leaves the computer, so only a voice that
 * runs on this computer (`localService`) is ever used, and only one for the language of the session. With no such voice
 * the player stays silent: a voice of another language would read the words wrongly.
 */

/** What of a `SpeechSynthesisVoice` is used. */
export type VoiceInfo = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService' | 'default'> & Partial<Pick<SpeechSynthesisVoice, 'voiceURI'>>;

/** What tells one voice from another. The browser may bring new objects for the same voice, so objects are not compared. */
export const voiceKey = (v: VoiceInfo): string => v.voiceURI || `${v.name}|${v.lang}`;

/** What of `speechSynthesis` is used. */
export interface Synth {
    getVoices(): VoiceInfo[];
    addEventListener(type: 'voiceschanged', listener: () => void): void;
    removeEventListener(type: 'voiceschanged', listener: () => void): void;
}

/** The part of a language tag before the first dash or underscore: `en_US` and `en-US` are both `en`. */
const primary = (lang: string): string => lang.trim().toLowerCase().split(/[-_]/)[0];

/** A voice on this computer, for the language, preferring the one Windows uses by default; none when there is no such voice. */
export const pickVoice = <V extends VoiceInfo>(voices: readonly V[], lang: string): V | undefined => {
    const want = primary(lang);
    if (!want) return undefined;
    const fits = voices.filter((v) => v.localService === true && primary(v.lang) === want);
    return fits.find((v) => v.default) ?? fits[0];
}

export type VoiceChoice = { status: 'loading' } | { status: 'ready'; voice: VoiceInfo } | { status: 'none' };

/** Where the player says that Windows has no voice for the language: on the start card, on the planning card, or quietly near the controls. */
export type NoVoiceNote = 'start' | 'planning' | 'quiet';

/**
 * The player says it when there is no voice for the language (the learner who muted a voice they have never sees it). A session that is
 * all there says it on its start card, as it always did. One that arrives has no start card (it starts by itself with its first step), so
 * it says it on the planning card, which may be gone in a second, and then quietly near the controls while it is told.
 */
export const noVoiceNote = (o: { lang: string | undefined; choice: VoiceChoice; phase: Phase; live: boolean; hasSteps: boolean }): NoVoiceNote | null => {
    if (!o.lang || o.choice.status !== 'none') return null;
    if (!o.live) return o.phase === 'ready' ? 'start' : null;
    if (o.phase === 'ready') return o.hasSteps ? null : 'planning';
    return o.phase === 'telling' || o.phase === 'ended' ? 'quiet' : null;
};

/** How long the list of voices has to show up. It is empty at first and fills a few ms later. */
export const VOICE_WAIT_MS = 1500;

/**
 * Tells which voice to use for the language, and tells again when that changes: a voice that shows up later is taken,
 * one that goes away is dropped. It says `loading` until a voice is found or the wait is over, so that "no voice" is never
 * said before the list had its chance. It says each choice once.
 */
export const watchVoices = (synth: Synth | undefined, lang: string, onChange: (choice: VoiceChoice) => void, waitMs = VOICE_WAIT_MS): { stop(): void } => {
    if (!synth) {
        onChange({ status: 'none' });
        return { stop: () => undefined };
    }
    let waited = false;
    let stopped = false;
    let last: VoiceChoice | undefined;
    const update = () => {
        if (stopped) return;
        const voice = pickVoice(synth.getVoices(), lang);
        const next: VoiceChoice = voice ? { status: 'ready', voice } : { status: waited ? 'none' : 'loading' };
        const same = last && last.status === next.status && (last.status !== 'ready' || (next.status === 'ready' && voiceKey(last.voice) === voiceKey(next.voice)));
        if (same) return;
        last = next;
        onChange(next);
    };
    const timer = setTimeout(() => {
        waited = true;
        update();
    }, waitMs);
    synth.addEventListener('voiceschanged', update);
    update();
    return {
        stop: () => {
            stopped = true;
            clearTimeout(timer);
            synth.removeEventListener('voiceschanged', update);
        },
    };
};

export const MUTE_KEY = 'dozu.whiteboard.voiceMuted';

type Store = Partial<Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>>;

/** The learner's storage on this computer, or nothing where there is none or it is not allowed. */
export const browserStorage = (): Storage | undefined => {
    try {
        return typeof window === 'undefined' ? undefined : window.localStorage;
    } catch {
        return undefined;
    }
};

/** Whether the learner muted the voice, for both languages. The voice is on until they say otherwise. */
export const readMuted = (storage: Store | undefined = browserStorage()): boolean => {
    try {
        return storage?.getItem?.(MUTE_KEY) === '1';
    } catch {
        return false;
    }
};

export const writeMuted = (storage: Store | undefined, muted: boolean): void => {
    try {
        if (muted) storage?.setItem?.(MUTE_KEY, '1');
        else storage?.removeItem?.(MUTE_KEY);
    } catch {
        // a full or blocked storage only means the choice is not remembered
    }
};
