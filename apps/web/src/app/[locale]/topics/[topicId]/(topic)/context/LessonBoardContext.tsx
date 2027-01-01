'use client';

import { createContext, MutableRefObject, ReactNode, useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import { useLocale } from 'next-intl';
import { readQuestionsOn } from '@/components/whiteboard-player/questions';
import { lessonBoardService } from '../service/lessonBoard.service';
import type { BoardLanguage } from '../types/lessonBoard.type';
import type { TranscriptLine } from '../utils/boardPassage.utils';
import { createLessonBoardStore, LessonBoardState, LessonBoardStore } from '../utils/lessonBoard.store';

interface LessonBoardValue {
    store: LessonBoardStore;
    /** The lines of the video, put here by the transcript so a passage can be worked out anywhere on the page. */
    transcript: MutableRefObject<TranscriptLine[]>;
}

const LessonBoardContext = createContext<LessonBoardValue | null>(null);

/**
 * Holds one lesson's board above the lesson page, so hiding the lesson or closing the board loses nothing.
 */
export function LessonBoardProvider({ topicId, children }: { topicId: number; children: ReactNode }) {
    const locale = useLocale();
    const language = useRef<BoardLanguage>('en');
    language.current = locale === 'vi' ? 'vi' : 'en';
    const storeRef = useRef<LessonBoardStore | null>(null);
    storeRef.current ??= createLessonBoardStore({
        api: {
            overview: () => lessonBoardService.overview(topicId),
            make: (body, signal) => lessonBoardService.make(topicId, body, signal),
            save: (body) => lessonBoardService.save(topicId, body),
            checkAnswer: (answer, signal) => lessonBoardService.checkAnswer(topicId, answer, signal),
            reveal: () => lessonBoardService.reveal(topicId),
            ask: (body, signal) => lessonBoardService.ask(topicId, body, signal),
            explain: (body, signal) => lessonBoardService.explain(topicId, body, signal),
            object: (body, signal) => lessonBoardService.object(topicId, body, signal),
            remove: () => lessonBoardService.remove(topicId),
        },
        language: () => language.current,
        questionsOn: () => readQuestionsOn(),
    });
    const store = storeRef.current;
    const transcript = useRef<TranscriptLine[]>([]);
    const value = useRef<LessonBoardValue>({ store, transcript });

    useEffect(() => {
        void store.load();
        // what is typed and not saved yet goes out when the page is left
        const leave = () => void store.flush();
        window.addEventListener('pagehide', leave);
        return () => {
            window.removeEventListener('pagehide', leave);
            void store.flush();
            store.stop();
        };
    }, [store]);

    return <LessonBoardContext.Provider value={value.current}>{children}</LessonBoardContext.Provider>;
}

/** The board of this lesson, or `null` when the setting is off. */
export function useLessonBoardOptional(): {
    store: LessonBoardStore;
    state: LessonBoardState;
    transcript: MutableRefObject<TranscriptLine[]>;
} | null {
    const value = useContext(LessonBoardContext);
    // a store that is not there still needs the hook call: React requires the same hooks on every render
    const noop = useRef({ subscribe: () => () => undefined, getState: () => null }).current;
    const store = value?.store ?? noop;
    const state = useSyncExternalStore(
        store.subscribe,
        store.getState as () => LessonBoardState,
        store.getState as () => LessonBoardState,
    );
    return value ? { store: value.store, state, transcript: value.transcript } : null;
}

export function useLessonBoard() {
    const value = useLessonBoardOptional();
    if (!value) throw new Error('useLessonBoard must be used inside <LessonBoardProvider>');
    return value;
}
