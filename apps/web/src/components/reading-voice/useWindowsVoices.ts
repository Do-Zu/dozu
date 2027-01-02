'use client';

import { useEffect, useState } from 'react';
import { browserSynth } from '@/components/whiteboard-player/useVoice';
import { watchVoices, type Synth, type VoiceChoice } from '@/components/whiteboard-player/voice';

/** The Windows voice for each language, for the screens that say which voice reads what. Nothing until the list of voices has had its chance. */
export function useWindowsVoices(): Record<'en' | 'vi', VoiceChoice> {
    const [en, setEn] = useState<VoiceChoice>({ status: 'loading' });
    const [vi, setVi] = useState<VoiceChoice>({ status: 'loading' });
    useEffect(() => {
        const synth = browserSynth() as Synth | undefined;
        const watching = [watchVoices(synth, 'en', setEn), watchVoices(synth, 'vi', setVi)];
        return () => watching.forEach((w) => w.stop());
    }, []);
    return { en, vi };
}
