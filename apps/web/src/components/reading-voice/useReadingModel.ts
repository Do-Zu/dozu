'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { DEFAULT_VOICE } from '@/lib/reading-voice/reading.types';
import { voiceChoice } from '@/lib/reading-voice/choice';
import { readingService } from '@/lib/reading-voice/reading.service';
import { createReadingStore } from '@/lib/reading-voice/readingVoice.store';
import { createSamplePlayer } from '@/lib/reading-voice/sample';
import { browserClip } from '@/lib/reading-voice/sound';

/**
 * The reading voice and its popups, for one screen. With `enabled` false (the trial is off) it asks nothing of the Local Service:
 * the screen is as it was before there was a reading voice.
 */
export function useReadingModel(enabled = true) {
    const ref = useRef<ReturnType<typeof createReadingStore> | null>(null);
    ref.current ??= createReadingStore(readingService);
    const store = ref.current;
    const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
    useEffect(() => {
        if (!enabled) return;
        store.revive();
        void store.refresh();
        return () => store.dispose();
    }, [store, enabled]);
    return { store, state };
}

export type ReadingModel = ReturnType<typeof useReadingModel>;

/** "Listen" on the voices of one screen. Leaving the screen stops what plays. */
export function useSamples() {
    const ref = useRef<ReturnType<typeof createSamplePlayer> | null>(null);
    ref.current ??= createSamplePlayer({ api: readingService, make: browserClip });
    const player = ref.current;
    const state = useSyncExternalStore(player.subscribe, player.getState, player.getState);
    useEffect(() => () => player.dispose(), [player]);
    return { player, state };
}

/** The voice the Learner chose: Female 1 until they choose. */
export function useChosenVoice() {
    return useSyncExternalStore(voiceChoice.subscribe, voiceChoice.get, () => DEFAULT_VOICE);
}
