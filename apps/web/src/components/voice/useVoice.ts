'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { browserRecorder } from '@/lib/voice/recorder';
import { voiceService } from '@/lib/voice/voice.service';
import { createVoiceInputStore } from '@/lib/voice/voiceInput.store';
import { createVoiceModelStore } from '@/lib/voice/voiceModel.store';

/** The model and its popups, for one screen. */
export function useVoiceModel() {
    const ref = useRef<ReturnType<typeof createVoiceModelStore> | null>(null);
    ref.current ??= createVoiceModelStore(voiceService);
    const store = ref.current;
    const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
    useEffect(() => {
        store.revive();
        return () => store.dispose();
    }, [store]);
    return { store, state };
}

/** The recording of one box. Leaving the box ends it and keeps nothing. */
export function useVoiceInput(onText: (text: string) => void) {
    const latest = useRef(onText);
    latest.current = onText;
    const ref = useRef<ReturnType<typeof createVoiceInputStore> | null>(null);
    ref.current ??= createVoiceInputStore({
        api: voiceService,
        recorder: browserRecorder,
        onText: (text) => latest.current(text),
    });
    const store = ref.current;
    const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
    useEffect(() => () => store.cancel(), [store]);
    return { store, state };
}

export type VoiceModel = ReturnType<typeof useVoiceModel>;
export type VoiceInput = ReturnType<typeof useVoiceInput>;
