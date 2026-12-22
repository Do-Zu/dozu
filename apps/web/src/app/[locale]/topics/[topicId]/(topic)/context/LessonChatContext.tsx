'use client';

import React, { createContext, ReactNode, useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import { launchTokenHeaders } from '@/lib/desktop-target';
import { listConnections, listModels, selectModel } from '@/services/ai/providerConnections.service';
import { readProviderRequestError } from '@/utils/ai/providerErrors';
import { lessonChatService } from '../service/lessonChat.service';
import { ChatModelStore, createChatModelStore } from '../utils/chatModel.store';
import { createLessonChatStore, LessonChatStore } from '../utils/lessonChat.store';

const LessonChatContext = createContext<LessonChatStore | null>(null);
const ChatModelContext = createContext<ChatModelStore | null>(null);

const newChatModelStore = () =>
    createChatModelStore({
        listConnections: async () => (await listConnections()).data.connections,
        listModels: async () => (await listModels()).data.connections,
        selectModel: async (payload) => {
            try {
                return (await selectModel(payload)).data.connection;
            } catch (error) {
                // the Local Service's own words, not the HTTP client's
                throw new Error(readProviderRequestError(error, 'The Local Service could not save it.').message);
            }
        },
    });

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
    const modelRef = useRef<ChatModelStore | null>(null);
    modelRef.current ??= newChatModelStore();

    useEffect(() => () => store.dispose(), [store]);

    return (
        <LessonChatContext.Provider value={store}>
            <ChatModelContext.Provider value={modelRef.current}>{children}</ChatModelContext.Provider>
        </LessonChatContext.Provider>
    );
}

export function useChatModel() {
    const store = useContext(ChatModelContext);
    if (!store) {
        throw new Error('useChatModel must be used inside <LessonChatProvider>');
    }
    const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
    return { state, store };
}

export function useLessonChat() {
    const store = useContext(LessonChatContext);
    if (!store) {
        throw new Error('useLessonChat must be used inside <LessonChatProvider>');
    }
    const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
    return { state, store };
}
