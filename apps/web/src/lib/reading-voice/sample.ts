import type { Clip, ReadingApi, Sound, SpeechLanguage, SpeechReply, VoiceId } from './reading.types';

/** What "Listen" says: a sentence of the explanations the Learner heard when the voice was chosen. */
export const SAMPLE_TEXT: Record<SpeechLanguage, string> = {
    en: 'A vaccine shows your body what the virus looks like.',
    vi: 'Vắc-xin cho cơ thể bạn thấy con vi-rút trông như thế nào.',
};

export interface SampleState {
    /** The voice being made or played. */
    voice: VoiceId | null;
    /** The Local Service could not make it. */
    failed: boolean;
}

/**
 * "Listen" on a voice: one sample at a time, and pressing it again stops it. Made samples are kept, so the second time is at once.
 * Whatever else is playing on the page is the caller's business: the explanation is paused while a popup is open.
 */
export function createSamplePlayer(options: { api: Pick<ReadingApi, 'speech'>; make: (reply: SpeechReply) => Clip }) {
    let state: SampleState = { voice: null, failed: false };
    const listeners = new Set<() => void>();
    const made = new Map<string, Clip>();
    let abort: AbortController | null = null;
    let sound: Sound | null = null;
    /** Counts the presses, so that a sample that arrives after another press is not played. */
    let press = 0;

    const set = (patch: Partial<SampleState>) => {
        state = { ...state, ...patch };
        listeners.forEach((listener) => listener());
    };

    const silence = () => {
        abort?.abort();
        abort = null;
        if (sound) {
            sound.onended = sound.onerror = null;
            sound.pause();
            sound.release();
            sound = null;
        }
    };

    return {
        getState: () => state,
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => void listeners.delete(listener);
        },

        async listen(voice: VoiceId, language: SpeechLanguage): Promise<void> {
            const mine = ++press;
            const was = state.voice;
            silence();
            if (was === voice) {
                set({ voice: null, failed: false });
                return;
            }
            set({ voice, failed: false });
            const key = `${language}|${voice}`;
            let clip = made.get(key);
            if (!clip) {
                abort = new AbortController();
                try {
                    const reply = await options.api.speech({ text: SAMPLE_TEXT[language], language, voice, priority: 'now' }, abort.signal);
                    clip = options.make(reply);
                    made.set(key, clip);
                } catch {
                    if (mine === press) set({ voice: null, failed: true });
                    return;
                }
            }
            if (mine !== press) return;
            const playing = clip.open();
            sound = playing;
            const done = () => {
                if (sound !== playing) return;
                silence();
                set({ voice: null });
            };
            playing.onended = done;
            playing.onerror = () => {
                done();
                set({ failed: true });
            };
            try {
                await playing.play();
            } catch {
                if (mine === press) {
                    silence();
                    set({ voice: null, failed: true });
                }
            }
        },

        /** The popup closes, or the page is left. */
        stop(): void {
            press++;
            silence();
            set({ voice: null });
        },

        dispose(): void {
            press++;
            silence();
            made.forEach((clip) => clip.release());
            made.clear();
        },
    };
}

export type SamplePlayer = ReturnType<typeof createSamplePlayer>;
