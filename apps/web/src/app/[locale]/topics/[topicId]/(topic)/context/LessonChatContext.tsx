'use client';

import React, { createContext, ReactNode, useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import { launchTokenHeaders } from '@/lib/desktop-target';
import { lessonChatService } from '../service/lessonChat.service';
import { createLessonChatStore, LessonChatStore } from '../utils/lessonChat.store';

const LessonChatContext = createContext<LessonChatStore | null>(null);

/** Holds one lesson's chat above its tabs: a reply keeps arriving while the learner is on another tab. */
export function LessonChatProvider({ topicId, children }: { topicId: number; children: ReactNode }) {
    const storeRef = useRef<LessonChatStore | null>(null);
    if (!storeRef.current) {
        storeRef.current = createLessonChatStore({
            getChat: () => lessonChatService.getChat(topicId),
            clearChat: () => lessonChatService.clearChat(topicId),
            streamUrl: lessonChatService.streamUrl(topicId),
            headers: launchTokenHeaders,
        });
    }
    const store = storeRef.current;

    useEffect(() => () => store.dispose(), [store]);

    return <LessonChatContext.Provider value={store}>{children}</LessonChatContext.Provider>;
}

export function useLessonChat() {
    const store = useContext(LessonChatContext);
    if (!store) {
        throw new Error('useLessonChat must be used inside <LessonChatProvider>');
    }
    const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
    return { state, store };
}
