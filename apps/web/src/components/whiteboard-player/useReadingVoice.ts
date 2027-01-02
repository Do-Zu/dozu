'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useChosenVoice, useReadingModel, type ReadingModel } from '@/components/reading-voice/useReadingModel';
import { voiceChoice } from '@/lib/reading-voice/choice';
import { readingService } from '@/lib/reading-voice/reading.service';
import { percentOf } from '@/lib/reading-voice/readingVoice.store';
import { createSpeechCache } from '@/lib/reading-voice/speechCache';
import { browserClip } from '@/lib/reading-voice/sound';
import type { PlayerState, Timeline } from './engine';
import { createReadingSource, type LetDown, type ReadingSource } from './readingSource';
import { speechAhead } from './speechAhead';
import type { WordSource } from './wordSource';

/**
 * The reading voice inside the player: whether it is there, the download as the button shows it, the word source that plays
 * its sounds, and what is made ahead (what is told now, and what may be told next: a sentence, the question of a step, the
 * sentence that helps, the reason; see `speechAhead.ts`) None of it exists, and the Local Service is not asked anything, while the trial is off.
 */
export interface ReadingVoiceOptions {
    /** The trial is on and the session has a language. */
    enabled: boolean;
    lang: 'en' | 'vi' | undefined;
    timeline: Timeline;
    state: PlayerState;
    /** The learner muted the voice: nothing is made. */
    muted: boolean;
    /** The Windows voice of the language as a word source, if there is one: the voice after this one. */
    windows: WordSource | undefined;
    /** The timer: the voice after that. */
    timer: WordSource;
}

export interface ReadingVoice {
    model: ReadingModel;
    /** The voice is on this computer (whether or not it is in use yet). */
    installed: boolean;
    downloading: boolean;
    percent: number;
    /** A Dozu voice is there, is coming, or is not known yet (the first moments): "no voice" is not said, and "Get a voice" is not shown. */
    covered: boolean;
    /** What the Local Service says is known, so "Get a voice" can be shown. */
    known: boolean;
    /** The word source for the voice, from the next sentence after it came; nothing until then or when it is not installed. */
    source: ReadingSource | undefined;
    /** A sentence is being made that the player waits for. */
    waiting: boolean;
    /** Why the rest of the explanation goes to the next voice, if it does. */
    given: LetDown | null;
    /** The learner turns the voice on again, or asks for it again: it is tried again. */
    retry(): void;
}

export const useReadingVoice = ({ enabled, lang, timeline, state, muted, windows, timer }: ReadingVoiceOptions): ReadingVoice => {
    const model = useReadingModel(enabled);
    const status = model.state.status;
    const installed = enabled && status?.state === 'installed';
    const downloading = enabled && status?.state === 'downloading';
    const percent = downloading ? percentOf(status) : 0;

    // a voice that comes while the explanation is told starts with the next sentence, not in the middle of this one
    const [hold, setHold] = useState<{ g: number; phase: string; beat: string } | null>(null);
    const busy = useRef(false);
    useEffect(() => {
        if (downloading) busy.current = true;
    }, [downloading]);
    useEffect(() => {
        if (installed && busy.current) {
            busy.current = false;
            setHold({ g: state.g, phase: state.phase, beat: state.beat });
        }
        // the moment it came is the one that counts
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [installed]);
    useEffect(() => {
        // a new sentence, or the question, the help or the reason after it, is a new thing told
        if (hold && (state.g !== hold.g || state.phase !== hold.phase || state.beat !== hold.beat)) setHold(null);
    }, [hold, state.g, state.phase, state.beat]);
    const usable = installed && !hold;

    const chosen = useChosenVoice();
    const cache = useMemo(
        () =>
            enabled && lang
                ? createSpeechCache({
                      api: readingService,
                      language: () => lang,
                      voice: () => voiceChoice.get(),
                      make: browserClip,
                      // a sentence made ahead that finds the voice gone: the status says so now, not with the next sentence
                      onFailure: (error) => {
                          if (error.failure === 'not_installed') void model.store.refresh();
                      },
                  })
                : undefined,
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [enabled, lang],
    );
    useEffect(() => () => cache?.close(), [cache]);

    // the model is loaded when the explanation opens with the voice there, so the first sentence does not wait for it
    useEffect(() => {
        if (installed) void readingService.load();
    }, [installed]);

    const latest = useRef({ windows, timer });
    latest.current = { windows, timer };
    const [waiting, setWaiting] = useState(false);
    const [given, setGiven] = useState<LetDown | null>(null);
    const { store } = model;
    const source = useMemo(
        () =>
            cache
                ? createReadingSource({
                      clips: cache,
                      next: () => ({ source: latest.current.windows ?? latest.current.timer, reads: !!latest.current.windows }),
                      onWaiting: setWaiting,
                      onGiveUp: setGiven,
                      // the voice was deleted: the status says so, and the next voice takes over
                      onGone: () => void store.refresh(),
                  })
                : undefined,
        [cache, store],
    );

    // what is made: what is told now and what may come next (`speechAhead`: a sentence, the question, the help or the reason), and nothing when the voice is not in use
    const active = usable && !muted && given === null;
    const ahead = speechAhead(timeline, state);
    const aheadKey = ahead.next.join('\u0000');
    useEffect(() => {
        if (!cache) return;
        if (!active) cache.want(undefined, []);
        else cache.want(ahead.now, ahead.next);
        // the texts, not the object: the request that is waited for is kept while the same is wanted
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cache, active, ahead.now, aheadKey, chosen]);

    // nothing is waited for when the voice is not in use
    useEffect(() => {
        if (!active) setWaiting(false);
    }, [active]);

    return {
        model,
        installed,
        downloading,
        percent,
        covered: enabled && (installed || downloading || (status === null && !model.state.unreachable)),
        known: enabled && status !== null,
        source: usable ? source : undefined,
        waiting: active && waiting,
        given: usable ? given : null,
        retry: () => {
            source?.retry();
            cache?.forgive();
            setGiven(null);
        },
    };
};
