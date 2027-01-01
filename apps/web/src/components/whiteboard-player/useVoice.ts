'use client';

import { useCallback, useEffect, useState } from 'react';
import { readQuestionsOn, writeQuestionsOn } from './questions';
import { browserStorage, readMuted, watchVoices, writeMuted, type Synth, type VoiceChoice } from './voice';

/** The browser's speech synthesis, where there is one. */
export const browserSynth = (): SpeechSynthesis | undefined => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : undefined);

/**
 * The Windows voice for a language (`en`, `vi`): `loading` until the list of voices has had its chance, then `ready` with
 * the voice or `none`. Without a language there is nothing to read and the answer is `none` at once.
 */
export const useVoiceChoice = (lang: string | undefined): VoiceChoice => {
    const [choice, setChoice] = useState<VoiceChoice>({ status: lang ? 'loading' : 'none' });
    useEffect(() => {
        if (!lang) {
            setChoice({ status: 'none' });
            return;
        }
        const synth = browserSynth();
        const watching = watchVoices(synth as Synth | undefined, lang, setChoice);
        // leaving the page ends the sound with it
        const hush = () => synth?.cancel();
        window.addEventListener('pagehide', hush);
        return () => {
            watching.stop();
            window.removeEventListener('pagehide', hush);
        };
    }, [lang]);
    return choice;
};

/** Whether the learner muted the voice. It is remembered on this computer, for both languages. */
export const useVoiceMute = (): [boolean, (muted: boolean) => void] => {
    const [muted, setMuted] = useState(false);
    // read after the page is drawn, so that the first draw is the same on the server and in the browser
    useEffect(() => setMuted(readMuted()), []);
    const set = useCallback((next: boolean) => {
        setMuted(next);
        writeMuted(browserStorage(), next);
    }, []);
    return [muted, set];
};

/** Whether the learner wants the question after each step. On until they turn it off, and remembered on this computer. */
export const useQuestionsOn = (): [boolean, (on: boolean) => void] => {
    const [on, setOn] = useState(true);
    // read after the page is drawn, so that the first draw is the same on the server and in the browser
    useEffect(() => setOn(readQuestionsOn()), []);
    const set = useCallback((next: boolean) => {
        setOn(next);
        writeQuestionsOn(browserStorage(), next);
    }, []);
    return [on, set];
};
