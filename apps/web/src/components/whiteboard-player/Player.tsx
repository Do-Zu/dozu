'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, CircleHelp, Eye, Loader2, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Whiteboard, type SceneCamera, type SceneViewport, type WhiteboardScene } from '@/components/whiteboard/Whiteboard';
import { createBoardStore, type BoardStore } from '@/components/whiteboard/boardStore';
import type { BoardView } from '@/components/whiteboard/types';
import { toScreen, visibleRect, type Camera } from './camera';
import { arrivingRowWidth, layoutArriving } from './arrivingLayout';
import { lostNoteKey, trackSteps, type Arrival } from './arrival';
import { AskLayer } from './AskLayer';
import { HoldLine, NextFill, SecondsLeft } from './AutoNextParts';
import { AskTiles } from './AskTiles';
import { arrowObstacles } from './askMarks';
import { askShow, dimScene } from './askFrame';
import { AUTO_NEXT_MS, autoNext, questionsSettled } from './autoNext';
import { boardUnderTiles } from './boardUnderTiles';
import { countdownRow } from './countdownRow';
import { nextButton } from './nextButton';
import { askView, NO_ASK } from './askView';
import { beatText, beatWords, hearAgain, helpSentence, initialState, makeTimeline, type Phase, position, reduce, settleMs, stepProgress, type Action } from './engine';
import type { Rect } from './geometry';
import { creditLine, layoutSession, type PictureNode, type SceneLayout } from './layout';
import { playableQuestions, type StepQuestion } from './questions';
import SceneView from './SceneView';
import { boardAt, shownRect } from './scene';
import { pickRowWidth, tutorCamera } from './tutorCamera';
import { followThings } from './follow';
import { arrangeWhole } from './wholeLayout';
import type { Licence, Session } from './types';
import ReadingVoiceDialog from '@/components/reading-voice/ReadingVoiceDialog';
import { isWhiteboardExplainEnabled } from '@/lib/whiteboard-explain';
import { BoardNote, GetVoiceButton, ReadyNote } from './ReadingParts';
import { toldKey } from './speechAhead';
import { useReadingVoice } from './useReadingVoice';
import { useAutoNext, usePageHidden } from './useAutoNext';
import { useQuestionsOn, useVoiceChoice, useVoiceMute, browserSynth } from './useVoice';
import { noVoiceNote, type VoiceChoice } from './voice';
import { createVoiceSource, type Speaker } from './voiceSource';
import { timerSource, type WordSource } from './wordSource';

/**
 * The explaining player: a session told one sentence at a time on the whiteboard. It owns the playback state (the pure
 * engine in `engine.ts`), a source of words (a Windows voice when there is one for the language and it is not muted, a
 * timer otherwise), and the board it draws on; everything the board shows is a function of the session and where
 * playback is (`scene.ts`). The tutor waits after every step.
 */

export interface PlayerProps {
    session: Session;
    /** The learner's drawings. Kept by the caller, they outlive a step and the player itself. */
    store?: BoardStore;
    /** Where in the lesson the sentence being told comes from ('' when nothing is), for the lesson column to light up. */
    onLitChange?: (at: string) => void;
    /** Called when the phase changes (ready, telling, ended, whole), for a page that makes room for the final picture. */
    onPhaseChange?: (phase: Phase) => void;
    /** Where the word positions come from when there is no voice (a timer unless a test says otherwise). */
    source?: WordSource;
    /** The language of the session. With it the sentences are read aloud by a voice installed in Windows, if there is one for it. */
    voiceLang?: 'en' | 'vi';
    /**
     * Given when the session is written while it is told: `session` then holds the steps that have arrived. The player starts with
     * the first step, lists the planned steps in the track, goes on by itself only for a learner who asked for the next step, and
     * lays the board out so that nothing moves when a step arrives. Not given, the session is whole and told as it always was.
     */
    arrival?: Arrival;
    /**
     * The question that closes each step (from 0), where there is one: the player asks it at the end of the step, in the place of
     * the sentences, and the learner answers by tapping a part of the board. Given (even empty) the player offers the button that
     * turns the questions off. They may arrive after the steps: a step that ended waits for its question if the learner is still there.
     */
    questions?: Array<StepQuestion | undefined>;
    /**
     * No more questions will come (with `arrival`: the request for them ended, failed or was never made). Until then a step that ended
     * without a question waits a little, at most `QUESTION_HOLD_MS`, before it goes on by itself, so that a question is not lost.
     * Not given, the questions are all there.
     */
    questionsEnded?: boolean;
    className?: string;
}

const EMPTY_BOARD: BoardView = { shape: 'map', question: '', parts: [], links: [], slotPartId: '' };
/** How long the board has to keep its size before the final picture is arranged for it. */
const SETTLE_MS = 160;
const BLUE = 'text-blue-700 dark:text-blue-300';
const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:focus-visible:ring-blue-400';

/** Whether a key press is text for something that is written in, or belongs to a link or a thing on the board. */
const writes = (target: EventTarget | null): boolean => !!(target as HTMLElement | null)?.closest?.('a, input, textarea, select, [contenteditable="true"], .react-flow__node');

/** Keys that only move about the page: they are no touch of the board. */
const NOT_TOUCHING = new Set(['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'Escape']);

/** Whether a key press belongs to something that uses it itself. */
const takesKeys = (target: EventTarget | null): boolean => !!(target as HTMLElement | null)?.closest?.('button, a, input, textarea, select, [contenteditable="true"], .react-flow__node');

interface PictureOverlayProps {
    layout: SceneLayout;
    openId: string | undefined;
    camera: Camera | undefined;
    size: { w: number; h: number };
    reduced: boolean;
    credit: (node: PictureNode) => string;
}

const PictureOverlay = ({ layout, openId, camera, size, reduced, credit }: PictureOverlayProps) => {
    const last = useRef<PictureNode | undefined>(undefined);
    const node = openId ? (layout.nodes.find((n) => n.id === openId && n.kind === 'picture') as PictureNode | undefined) : undefined;
    if (node) last.current = node;
    const shown = node ?? last.current;
    const side = Math.max(160, Math.min(440, size.w * 0.42, size.h - 180));
    const left = (size.w - side) / 2;
    const top = Math.max(10, (size.h - side - 80) / 2 - 20);
    const target = shown && camera ? toScreen({ x: shown.rect.x + shown.tile.x, y: shown.rect.y + shown.tile.y, w: shown.tile.w, h: shown.tile.h }, camera) : { x: left, y: top, w: side, h: side };
    return (
        <AnimatePresence custom={target}>
            {node && node.image && (
                <motion.figure
                    key={node.id}
                    aria-hidden
                    custom={target}
                    className="pointer-events-none absolute left-0 top-0 z-20 m-0"
                    style={{ width: side, transformOrigin: '0 0' }}
                    initial={reduced ? false : { x: left, y: top + 24, scale: 0.7, opacity: 0 }}
                    animate={{ x: left, y: top, scale: 1, opacity: 1 }}
                    exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { x: target.x, y: target.y, scale: target.w / side, opacity: [1, 1, 0], transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1], opacity: { duration: 0.7, times: [0, 0.8, 1] } } }}
                    transition={reduced ? { duration: 0 } : { duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                >
                    <div className="overflow-hidden rounded-2xl border-2 border-border-strong bg-muted shadow-2xl" style={{ width: side, height: side }}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- a fixed picture of the session */}
                        <img src={node.image.src} alt="" className="size-full object-cover" draggable={false} />
                    </div>
                    <motion.figcaption initial={{ opacity: 1 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} className="mt-2 rounded-lg bg-card px-3 py-2 text-[16px] leading-[22px] text-body-foreground shadow-lg" style={{ width: side }}>
                        <span className="block font-semibold">{credit(node)}</span>
                        <span className="block text-muted-foreground">{node.image.note}</span>
                    </motion.figcaption>
                </motion.figure>
            )}
        </AnimatePresence>
    );
};

export const Player = ({ session, store: given, onLitChange, onPhaseChange, source = timerSource, voiceLang, arrival, questions, questionsEnded, className }: PlayerProps) => {
    const t = useTranslations('whiteboard.player');
    const tSource = useTranslations('whiteboard.source');
    const tReading = useTranslations('readingVoice.player');
    const reduced = !!useReducedMotion();

    const live = !!arrival;
    const more = arrival?.status === 'arriving';
    const [questionsOn, setQuestionsOn] = useQuestionsOn();
    const asking = !!questions && questionsOn;
    const asked = useMemo(() => (asking ? playableQuestions(session, questions) : []), [asking, session, questions]);
    const timeline = useMemo(() => makeTimeline(session, more, asked), [session, more, asked]);
    // the word source reads the timeline as it is when a sentence starts: a step that arrives does not start the sentence again
    const timelineRef = useRef(timeline);
    timelineRef.current = timeline;
    const licences = useMemo<Record<Licence, string>>(
        // eslint-disable-next-line @typescript-eslint/naming-convention -- the keys are the licence ids of the session format
        () => ({ 'public-domain': t('licences.publicDomain'), cc0: t('licences.cc0'), 'cc-by': t('licences.ccBy'), 'cc-by-sa': t('licences.ccBySa') }),
        [t],
    );
    // the size of the board, for the rows of things and for the picture that opens large
    const boardRef = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState({ w: 0, h: 0 });
    useEffect(() => {
        const el = boardRef.current;
        if (!el) return;
        const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
        ro.observe(el);
        setSize({ w: el.clientWidth, h: el.clientHeight });
        return () => ro.disconnect();
    }, []);

    const [state, dispatch] = useReducer((s: ReturnType<typeof initialState>, a: Action) => reduce(timeline, s, a), undefined, initialState);
    // a run of the word source ends when the learner starts the same sentence again, so each of those starts a new one
    const [run, setRun] = useState(0);
    // the sentence (`g`) a voice let down, which has to be announced to a screen reader after all
    const [lostKey, setLostKey] = useState<string | null>(null);
    // the timer of a step that goes on by itself: what the learner does ends it at once, before anything is rendered
    const cancelAuto = useRef<() => void>(() => undefined);
    const act = useCallback((action: Action) => {
        if (action.type !== 'words' && action.type !== 'finish') {
            cancelAuto.current();
            setRun((n) => n + 1);
            setLostKey(null);
        }
        dispatch(action);
    }, []);

    const own = useRef<BoardStore>();
    const store = given ?? (own.current ??= createBoardStore());

    const phase = state.phase;
    // the rows follow the width of the board until the session starts, and stay as they are after
    // (a session that is still arriving cannot be tried at several widths: its width follows the board)
    const [rowWidth, setRowWidth] = useState(() => (live ? arrivingRowWidth(size) : pickRowWidth(session, size)));
    useEffect(() => {
        if (phase === 'ready' && size.w > 0) setRowWidth(live ? arrivingRowWidth(size) : pickRowWidth(session, size, licences));
    }, [phase, size, session, licences, live]);
    const layout = useMemo(() => (live ? layoutArriving(session, { licenceNames: licences, rowWidth }) : layoutSession(session, { licenceNames: licences, rowWidth })), [session, licences, rowWidth, live]);
    const here = timeline.sentences[state.g];
    const pos = useMemo(() => position(timeline, state), [timeline, state]);
    const scene = useMemo(() => boardAt(session, layout, pos, timeline), [session, layout, pos, timeline]);
    const progress = useMemo(() => stepProgress(timeline, state), [timeline, state]);
    // the question of the step that is told: the parts that can be tapped, and what is marked
    const ask = useMemo(() => (phase === 'telling' || phase === 'ended' ? askView(timeline, state) : NO_ASK), [timeline, state, phase]);

    // the voice: one installed in Windows for the language of the session, unless the learner muted it
    const choice = useVoiceChoice(voiceLang);
    const [muted, setMuted] = useVoiceMute();
    const voice = choice.status === 'ready' ? choice.voice : undefined;
    const voiceSource = useMemo(() => {
        const synth = browserSynth();
        return voice && synth ? createVoiceSource({ synth: synth as unknown as Speaker, voice, fallback: source }) : undefined;
    }, [voice, source]);
    // the Dozu voice, if the learner has downloaded it and the trial is on: it comes first, then the Windows voice, then the timer
    const trial = isWhiteboardExplainEnabled() && !!voiceLang;
    const reading = useReadingVoice({ enabled: trial, lang: voiceLang, timeline, state, muted, windows: voiceSource, timer: source });
    const voiceOn = (!!voiceSource || !!reading.source) && !muted;
    // a voice that was given up (it let down two sentences in a row) is asked again with each new step, and when the learner turns it on
    const stepNow = here?.step;
    useEffect(() => voiceSource?.retry(), [voiceSource, stepNow]);
    const words = !voiceOn ? source : (reading.source ?? voiceSource ?? source);
    // no sound is coming: the learner muted it, or the Dozu voice gave up and no Windows voice is there to go on
    const silent = muted || (reading.given !== null && !voiceSource);
    const hasVoice = !!voice || reading.installed;

    // the words: from the source, one sentence at a time, until the sentence and the board's time to settle are over.
    // Muting or turning the voice on starts the source again from the word shown: the sentence does not jump or repeat.
    const stateRef = useRef(state);
    stateRef.current = state;
    useEffect(() => {
        if (phase !== 'telling' || state.paused) return;
        const now = stateRef.current;
        const flat = timelineRef.current.sentences[now.g];
        // what is told is the sentence, or (after a step with a question) the question, the sentence that helps, or the reason
        const sentence = now.beat === 'sentence';
        const job = { text: sentence ? flat.sentence.say : beatText(timelineRef.current, now), words: sentence ? flat.words.length : beatWords(timelineRef.current, now).length, from: now.shown, settleMs: settleMs(sentence ? flat.sentence : { moves: [] }), rate: now.speed, instant: reduced };
        const running = words.start(job, { onWords: (shown) => dispatch({ type: 'words', shown }), onFinish: () => dispatch({ type: 'finish' }), onFallback: () => setLostKey(toldKey(now)) });
        return () => running.stop();
    }, [phase, state.paused, state.g, state.beat, state.speed, run, reduced, words]);

    // a popup of the reading voice holds the explanation, and lets it go on when it is closed (unless the learner paused it meanwhile)
    const popupOpen = reading.model.state.dialog !== null;
    const heldByPopup = useRef(false);
    useEffect(() => {
        if (popupOpen) {
            heldByPopup.current = stateRef.current.phase === 'telling' && !stateRef.current.paused;
            if (heldByPopup.current) act({ type: 'pause' });
        } else if (heldByPopup.current) {
            heldByPopup.current = false;
            act({ type: 'resume' });
        }
    }, [popupOpen, act]);

    // a session that arrives starts with its first step; and goes on to the next for a learner who asked for it when it arrives
    const hasSteps = timeline.steps.length > 0;
    // with the Dozu voice there, coming or not yet known, there is no "no voice" to say
    const covered: VoiceChoice = reading.covered ? { status: 'loading' } : choice;
    const noVoice = noVoiceNote({ lang: voiceLang, choice: covered, phase, live, hasSteps });
    const noVoiceText = (language: 'en' | 'vi') => (trial ? tReading('noVoice', { language: t(`voiceLanguage.${language}`) }) : t('noVoice', { language: t(`voiceLanguage.${language}`) }));
    useEffect(() => {
        if (live && phase === 'ready' && hasSteps) act({ type: 'start' });
    }, [live, phase, hasSteps, act]);
    useEffect(() => {
        if (state.waiting) dispatch({ type: 'arrived' });
    }, [state.waiting, timeline]);
    // a question that arrives (or is turned off) while a step waits: the step that ended opens it, or goes back to as it was
    useEffect(() => {
        dispatch({ type: 'sync' });
    }, [timeline]);

    const helpLit = helpSentence(timeline, state)?.sentence.at;
    useEffect(() => {
        // the whole picture is no sentence of the lesson: no line is lit
        // while the sentence that helps is told again, its place in the lesson is lit
        onLitChange?.(phase === 'whole' ? '' : (helpLit ?? scene.litAt));
    }, [scene.litAt, helpLit, phase, onLitChange]);

    useEffect(() => {
        onPhaseChange?.(phase);
    }, [phase, onPhaseChange]);

    // the camera
    const cameraRef = useRef<Camera>();
    const [camera, setCamera] = useState<Camera>();
    const onCamera = useCallback((c: SceneCamera) => {
        cameraRef.current = c;
        setCamera((prev) => (prev && prev.x === c.x && prev.y === c.y && prev.zoom === c.zoom ? prev : c));
    }, []);
    // the free part of the board as the camera last saw it: the final picture is arranged for it
    const [freeView, setFreeView] = useState<SceneViewport>();
    const freeViewRef = useRef<SceneViewport>();
    const lookedAt = useCallback((v: SceneViewport) => {
        const was = freeViewRef.current;
        if (was && was.w === v.w && was.h === v.h && was.top === v.top && was.bottom === v.bottom && was.left === v.left && was.right === v.right) return;
        freeViewRef.current = v;
        setFreeView(v);
    }, []);
    // the final picture: the same things arranged anew for the shape of the board; the steps keep their layout. It is made again when the board changes size.
    // ...once the board has stopped changing size (the page may fold the lesson away as the final picture opens), so the things glide once
    const [settled, setSettled] = useState<SceneViewport>();
    useEffect(() => {
        if (phase !== 'whole') {
            setSettled(undefined);
            return;
        }
        if (!freeView) return;
        const wait = setTimeout(() => setSettled(freeView), reduced ? 0 : SETTLE_MS);
        return () => clearTimeout(wait);
    }, [phase, freeView, reduced]);
    const wholeChoice = useMemo(() => (phase === 'whole' && settled ? arrangeWhole(session, settled, licences, live || undefined) : undefined), [phase, settled, session, licences, live]);
    // until then the camera stays where it was
    const holding = phase === 'whole' && !wholeChoice;
    const shownLayout = phase === 'whole' && wholeChoice ? wholeChoice.layout : layout;
    // the learner's drawings are shown by the things they were drawn on, wherever the things stand
    const follow = useMemo(() => (phase === 'whole' && wholeChoice ? followThings(layout, wholeChoice.layout) : undefined), [phase, layout, wholeChoice]);
    const arrangement = shownLayout === layout ? 'steps' : `whole:${Math.round(shownLayout.bounds.w)}x${Math.round(shownLayout.bounds.h)}`;

    const helpOrReason = ask.active && (state.beat === 'help' || state.beat === 'why');
    // while the question waits the parts stand as tiles over the board and the camera stays as it was: the tiles glide from where their parts are
    const tiles = ask.active && ask.turn && ask.parts.length > 0;
    const compute = useCallback(
        (viewport: SceneViewport) => {
            lookedAt(viewport);
            if ((holding || tiles) && cameraRef.current) return cameraRef.current;
            // the sentence that helps and the reason: what matters, as large as the least zoom allows
            const frame = helpOrReason ? askShow({ session, layout: shownLayout, timeline, state, scene, viewport })?.frame : undefined;
            return tutorCamera({ layout: shownLayout, scene, phase, viewport, reduced, previous: cameraRef.current, frame });
        },
        // the state is read when the beat changes (the key of the view), not at every word
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [shownLayout, scene, phase, reduced, lookedAt, holding, tiles, helpOrReason, session, timeline, state.beat, state.g, state.miss],
    );
    // the help and the reason: what is not shown is dimmed, and what is shown is what the camera frames
    const show = useMemo(
        () => (helpOrReason && freeView ? askShow({ session, layout: shownLayout, timeline, state, scene, viewport: freeView }) : undefined),
        // the beat, not every word
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [helpOrReason, freeView, session, shownLayout, timeline, state.beat, state.g, state.miss, scene],
    );
    const shownScene = useMemo(() => (show ? dimScene(scene, shownLayout, show) : scene), [show, scene, shownLayout]);
    const avoid = useMemo(() => (helpOrReason ? arrowObstacles(shownLayout, shownScene) : []), [helpOrReason, shownLayout, shownScene]);
    const ownKey = `${phase}|${state.g}|${scene.focus.join(',')}|${scene.focusRects.length}|${arrangement}|${ask.active ? `${state.beat}${ask.parts.length}` : ''}`;
    const keptKey = useRef(ownKey);
    if (!holding) keptKey.current = ownKey;
    const viewKey = keptKey.current;

    // the drawing tools give way while a question waits, and are back once it is answered or skipped
    const showTools = !ask.turn && (phase === 'ended' || phase === 'whole' || (phase === 'telling' && state.paused));
    const animate = phase === 'telling' && !state.paused;

    // the part of the board in view, so that a mark is not cut off at its edge
    const inView = useMemo(() => (camera && size.w > 0 ? visibleRect(camera, { w: size.w, h: size.h, top: 0, bottom: 0, left: 0, right: 0 }) : undefined), [camera, size.w, size.h]);
    const askTargets = useMemo(() => Object.fromEntries(ask.parts.flatMap((part) => (shownLayout.targets[part.id] ? [[part.id, shownLayout.targets[part.id].rect]] : []))) as Record<string, Rect>, [ask.parts, shownLayout]);
    const askQuestion = here ? timeline.questions[here.step] : undefined;
    const askLabels = useMemo(
        () => ({
            marks: { miss: t('ask.tagMiss'), right: t('ask.tagRight'), answer: t('ask.tagAnswer') },
            part: (part: { name: string; status: string }) => (part.status === 'tried' ? t('ask.partTried', { name: part.name }) : part.status === 'miss' ? t('ask.partMiss', { name: part.name }) : part.status === 'right' ? t('ask.partRight', { name: part.name }) : part.status === 'answer' ? t('ask.partAnswer', { name: part.name }) : part.name),
        }),
        [t],
    );
    // the first part takes the focus when the question opens after it was told, or after the help
    const [focusToken, setFocusToken] = useState(0);
    const tileLabels = useMemo(() => ({ group: t('ask.group', { question: askQuestion?.ask ?? '' }), part: askLabels.part }), [t, askQuestion, askLabels]);
    // where each part stands on the screen now, relative to the board: the tiles glide from there
    const askFrom = useMemo(
        () => (camera && tiles ? Object.fromEntries(ask.parts.flatMap((part) => (shownLayout.targets[part.id] ? [[part.id, toScreen(shownLayout.targets[part.id].rect, camera)]] : []))) : {}),
        // the tiles glide once, from where the parts were when they came up
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [tiles],
    );

    const whiteboardScene = useMemo<WhiteboardScene>(
        () => ({
            content: (
                <>
                    <SceneView layout={shownLayout} scene={shownScene} animate={animate} reduced={reduced} speed={state.speed} arrangement={arrangement} hidden={tiles} />
                    <AskLayer view={ask} rects={askTargets} zoom={camera?.zoom ?? 1} labels={askLabels} avoid={avoid} visible={inView} />
                </>
            ),
            view: { key: viewKey, instant: reduced, compute },
            bounds: phase === 'whole' ? shownLayout.bounds : shownRect(layout, scene),
            follow,
            onCamera,
        }),
        [follow, layout, shownLayout, arrangement, shownScene, avoid, scene, animate, reduced, state.speed, viewKey, compute, onCamera, phase, ask, askTargets, camera?.zoom, askLabels, tiles, inView],
    );

    // focus follows what the learner has to do next
    const rootRef = useRef<HTMLElement>(null);
    const primaryRef = useRef<HTMLButtonElement>(null);
    const pauseRef = useRef<HTMLButtonElement>(null);
    const trackRef = useRef<HTMLOListElement>(null);
    const before = useRef({ phase, beat: state.beat });
    useEffect(() => {
        const was = before.current;
        before.current = { phase, beat: state.beat };
        if (was.phase === phase && was.beat === state.beat) return;
        const active = document.activeElement;
        const gone = !active || active === document.body;
        const lost = gone || !!rootRef.current?.contains(active);
        if (!lost) return;
        if (state.beat === 'ask') {
            // the question is told to its end: focus stays on the part it is on, and is found again if it was lost
            if (was.beat === 'ask') {
                if (gone) setFocusToken((n) => n + 1);
                return;
            }
            // a question that arrived late opens without taking the focus from where it is
            if (was.beat === 'sentence' && phase === 'ended') return;
            setFocusToken((n) => n + 1);
            return;
        }
        if (phase === 'telling') pauseRef.current?.focus();
        else if (phase === 'ended') primaryRef.current?.focus();
        else if (phase === 'whole') trackRef.current?.querySelector('button')?.focus();
    }, [phase, state.beat]);

    const steps = trackSteps(timeline, session.steps.map((st) => st.name), arrival);
    const stepIndex = here ? here.step : 0;
    // the last step there is: the next one, if there is one, is not written yet
    const lastStep = stepIndex + 1 >= timeline.steps.length;
    const nextName = steps[stepIndex + 1]?.name;
    // the chip that says where the sentence comes from: not while a question or its reason is told
    const showSource = !!here && (phase === 'telling' || phase === 'ended') && state.beat !== 'why' && !ask.turn;
    const under = boardUnderTiles(tiles);
    const next = nextButton({ lastStep, more: !!more, nextName, t });
    // a narrow panel: the sentence a little smaller, and the board gives room to the words while a question waits
    const tight = size.w > 0 && size.w < 480;
    // a very narrow panel, or a narrow one while a question is in play: "Show me again" is its icon only, so that the buttons stay on one row
    const narrow = (size.w > 0 && size.w < 400) || (tight && ask.active);
    const waiting = phase === 'ended' && state.waiting;
    // the connection was lost: what is there is told to its end, and the learner is told so where it ends
    const lostNote = arrival?.status === 'lost' && hasSteps && (phase === 'whole' || (phase === 'ended' && lastStep));

    // a step that ends without a question goes on by itself after a few seconds (autoNext.ts): what Next does. It waits first, a little, for a
    // question that may still come. Pausing, touching the board, an open popup and a hidden page all keep it from going on.
    const [stayedRun, setStayedRun] = useState<number | null>(null);
    const stayed = stayedRun === run;
    const pageHidden = usePageHidden();
    const heldAuto = popupOpen || pageHidden;
    const questionsOver = questionsEnded !== false || arrival?.status === 'lost';
    const questionKnown = questionsSettled({ questions: asking ? questions : undefined, step: stepIndex, over: questionsOver });
    const decision = autoNext({ timeline, state, settled: questionKnown, stayed, lostHere: !!lostNote });
    const decisionRef = useRef(decision);
    decisionRef.current = decision;
    const auto = useAutoNext({
        stage: decision,
        held: heldAuto,
        stepKey: `${state.g}:${run}`,
        tickMs: reduced ? 1000 : 0,
        onGo: () => {
            if (decisionRef.current !== 'off') act({ type: 'next' });
        },
    });
    cancelAuto.current = auto.cancel;
    const autoOn = auto.stage !== 'off';
    // the seconds left, in text (no moving fill), need the room that "Show me again" would take in a narrow panel
    // the voice button, where there is one, leaves less room: its words and then those of "Show me again" give way below measured widths
    const getVoice = trial && !hasVoice && choice.status === 'none' && reading.known;
    const countRow = countdownRow({ width: size.w, voiceButton: getVoice, autoOn, seconds: reduced && autoOn });
    const againIcon = narrow || (tight && reduced && autoOn) || countRow.againIcon;
    /** The learner stays on this step: the countdown ends, and does not come back until a step is told again. */
    const stay = () => {
        auto.cancel();
        setStayedRun(run);
    };
    const pressPause = () => {
        if (phase === 'telling') {
            act({ type: 'togglePause' });
            return;
        }
        // the button is gone with the countdown: the focus goes to the button that is left to press
        if (document.activeElement === pauseRef.current) primaryRef.current?.focus();
        stay();
    };
    // touching the board (the pointer, the wheel, a key that writes or moves) keeps the step as it is: no drawing or half-written note is lost to a step that moved
    const touchBoard = () => {
        if (autoOn) stay();
    };

    const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
        if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
        const key = e.key.toLowerCase();
        if (e.key !== ' ' && key !== 'k') return;
        if (!takesKeys(e.target)) {
            if (phase === 'telling') {
                e.preventDefault();
                act({ type: 'togglePause' });
            } else if (autoOn) {
                e.preventDefault();
                stay();
            }
        } else if (autoOn && key === 'k' && !writes(e.target)) {
            // the focus is on Next (where it is when a step ends): Space is its own, but K does no harm there and stays on the step
            e.preventDefault();
            stay();
        }
    };

    // the caption is the sentence, or (after a step with a question) the question, the sentence that helps, or the reason
    const again = phase === 'whole' ? hearAgain(state).filter((step) => step < session.steps.length) : [];
    const captionWords = here ? beatWords(timeline, state) : [];
    const capSource = (state.beat === 'help' ? helpSentence(timeline, state) : here)?.sentence ?? here?.sentence;
    const sentenceText = phase === 'whole' ? t('wholeCaption') : (here?.sentence.say ?? '');
    // what the voice reads is not announced as well (it would be heard twice); the end of a step is, and so is a sentence the voice let down
    const voiceReads = voiceOn && phase === 'telling' && lostKey !== toldKey(state);
    // while the Dozu voice is being made, what it will say is not announced either: the wait is
    const making = voiceReads && reading.waiting ? tReading('making') : '';
    const partName = (id: string | undefined) => askQuestion?.parts.find((p) => p.id === id)?.name ?? '';
    // a question says what happened to the tap, and then what is told (unless the voice reads it); the end of a step is announced as it always was
    const askAnnouncement = (): string | undefined => {
        if (!askQuestion || state.beat === 'sentence') return undefined;
        const told = voiceReads ? making : ` ${beatText(timeline, state)}`;
        if (state.beat === 'ask') return phase === 'ended' || !voiceReads ? t('ask.announceAsk', { question: askQuestion.ask }) : making;
        if (state.beat === 'help') return `${t('ask.announceMiss')}${told ? ` ${told.trim()}` : ''}`.trim();
        const said = state.result === 'right' ? t('ask.announceRight', { name: partName(askQuestion.answer) }) : t('ask.announceShown', { name: partName(askQuestion.answer) });
        return `${said}${told ? ` ${told.trim()}` : ''}`.trim();
    };
    // the end of a step is announced once, and once more when it goes on by itself (when the countdown starts, not every second), or when the learner stays
    const endedText = () => {
        const over = t('stepEnded', { n: stepIndex + 1, name: session.steps[stepIndex].name });
        if (auto.stage === 'count') return `${over} ${t('autoNext.announce', { seconds: AUTO_NEXT_MS / 1000 })}`;
        return stayed ? t('autoNext.stayed') : over;
    };
    const announcement = phase === 'ready' ? '' : askAnnouncement() ?? (phase === 'ended' ? endedText() : voiceReads ? making : sentenceText);

    const credit = useCallback((node: PictureNode) => (node.image ? creditLine(node.image, licences) : ''), [licences]);

    // what is on the board, for whoever cannot see it: read on request, never announced
    const onBoard = useMemo(() => {
        const lines: string[] = [];
        for (const node of layout.nodes) {
            if (!scene.nodes[node.id]) continue;
            if (node.kind === 'picture') lines.push(t('pictureOf', { title: node.of, shows: node.shows, credit: node.image ? creditLine(node.image, licences) : '' }));
            else if (node.kind === 'strip') lines.push(t('chip', { things: node.chips.map((c) => c.label).join(', ') }) + (node.found ? `. ${t('found', { name: node.chips.find((c) => c.id === node.found)?.label ?? '' })}` : ''));
            else if (node.kind === 'compare') lines.push(`${node.on}: ${node.cards[0].name} (${node.cards[0].shows}), ${node.cards[1].name} (${node.cards[1].shows})`);
            else lines.push(node.label);
        }
        for (const e of scene.edges) {
            const edge = layout.edges.find((x) => x.id === e.id);
            if (!edge) continue;
            const from = layout.targets[edge.from]?.label ?? '';
            const to = layout.targets[edge.to]?.label ?? '';
            lines.push(edge.label ? t('arrow', { from, to, label: edge.label }) : t('arrowPlain', { from, to }));
        }
        return lines;
    }, [layout, scene, licences, t]);

    return (
        <section ref={rootRef} aria-label={t('label')} onKeyDown={onKeyDown} className={cn('flex h-full min-h-0 flex-col gap-3', className)} data-testid="player" data-phase={phase}>
            <div
                ref={boardRef}
                className={cn('relative flex-1', ask.active && (ask.turn || ask.lead) && tight ? 'min-h-[240px]' : 'min-h-[300px]')}
                onPointerDownCapture={touchBoard}
                onWheelCapture={touchBoard}
                onKeyDownCapture={(e) => {
                    if (!NOT_TOUCHING.has(e.key)) touchBoard();
                }}
            >
                {/* while the tiles are up nothing behind them can be reached: not with the pointer, the keyboard or a screen reader */}
                <div className={under.className} {...under.inert}>
                    <Whiteboard board={EMPTY_BOARD} store={store} scene={whiteboardScene} showTools={showTools} showZoom={!(ask.active && (ask.turn || ask.lead))} />
                </div>
                {tiles && (
                    <AskTiles view={ask} width={size.w - 2} height={size.h - 2} from={askFrom} labels={tileLabels} onTap={(id) => act({ type: 'tap', id })} focusToken={focusToken} reduced={reduced} />
                )}
                {!ask.active && noVoice === 'quiet' && voiceLang && (
                    // over the top margin of the board: it takes no room, so nothing around it moves and the panel gets no wider
                    <p data-testid="player-no-voice-live" className="pointer-events-none absolute left-2 top-2 z-10 max-w-[calc(100%-1rem)] rounded-md bg-background/85 px-2 py-0.5 text-sm leading-5 text-muted-foreground">
                        {noVoiceText(voiceLang)}
                    </p>
                )}
                {auto.stage === 'hold' && (
                    // over the top right of the board, under its attribution, where nothing else is: it takes no room, so nothing moves when it comes or goes
                    <div className="pointer-events-none absolute right-2 top-7 z-10 flex max-w-[calc(100%-1rem)] justify-end text-right">
                        <HoldLine text={t('autoNext.hold')} />
                    </div>
                )}
                {!ask.active && trial && (phase === 'telling' || phase === 'ended') && reading.model.state.note && <ReadyNote text={tReading('ready')} action={tReading('chooseVoice')} onChoose={() => reading.model.store.chooseVoice()} />}
                {!ask.active && trial && (phase === 'telling' || phase === 'ended') && reading.given !== null && !muted && (
                    <BoardNote testId="player-voice-given-up" text={tReading(`${reading.given}${voiceSource ? 'Windows' : ''}` as 'slow' | 'slowWindows' | 'broken' | 'brokenWindows')} />
                )}
                {!tiles && <PictureOverlay layout={layout} openId={scene.pictureOpen} camera={camera} size={size} reduced={reduced} credit={credit} />}
                {phase === 'ready' && !live && (
                    <div className="absolute inset-0 z-30 grid place-items-center overflow-auto rounded-lg bg-background/95 p-4">
                        <div className="w-full max-w-md rounded-2xl border bg-card p-6 text-body-foreground shadow-lg">
                            <h2 className="text-xl font-semibold leading-7">{session.title}</h2>
                            <p className="mt-1 text-[16px] leading-6 text-muted-foreground">{t('readyIntro', { count: steps.length })}</p>
                            <ol className="mt-4 flex flex-col gap-2">
                                {steps.map((s, i) => (
                                    <li key={i} className="flex items-center gap-3 text-[16px] leading-6">
                                        <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-info-soft text-sm font-semibold text-info-soft-foreground">
                                            {i + 1}
                                        </span>
                                        <span>{s.name}</span>
                                    </li>
                                ))}
                            </ol>
                            {noVoice === 'start' && (
                                <p data-testid="player-no-voice" className="mt-4 text-[16px] leading-6 text-muted-foreground">
                                    {noVoiceText(voiceLang!)}
                                </p>
                            )}
                            <Button type="button" data-testid="player-start" autoFocus className="mt-6 min-h-11 w-full text-[16px]" onClick={() => act({ type: 'start' })}>
                                {t('start')}
                            </Button>
                        </div>
                    </div>
                )}
                {phase === 'ready' && live && arrival && !hasSteps && (
                    <div className="absolute inset-0 z-30 grid place-items-center overflow-auto rounded-lg bg-background/95 p-4" data-testid="player-planning">
                        <div className="w-full max-w-md rounded-2xl border bg-card p-6 text-body-foreground shadow-lg">
                            {arrival.status === 'lost' ? (
                                <p role="status" className="text-[16px] leading-6">
                                    <b className="font-semibold">{t(`arrival.${lostNoteKey(arrival)}`)}</b> {t('arrival.lostHint')}
                                </p>
                            ) : (
                                <p role="status" className="text-[16px] leading-6">
                                    <b className="font-semibold">{arrival.plan.length ? t('arrival.planning') : t('arrival.reading')}</b> {arrival.plan.length ? t('arrival.planningHint') : t('arrival.readingHint')}
                                </p>
                            )}
                            {arrival.plan.length > 0 && (
                                <ol aria-label={t('arrival.planned')} className="mt-4 flex flex-col gap-2">
                                    {arrival.plan.map((name, i) => (
                                        <li key={i} className="flex items-center gap-3 text-[16px] leading-6">
                                            <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-info-soft text-sm font-semibold text-info-soft-foreground">
                                                {i + 1}
                                            </span>
                                            <span>{name}</span>
                                        </li>
                                    ))}
                                </ol>
                            )}
                            {noVoice === 'planning' && voiceLang && (
                                <p data-testid="player-no-voice" className="mt-4 text-[16px] leading-6 text-muted-foreground">
                                    {noVoiceText(voiceLang)}
                                </p>
                            )}
                            {arrival.status === 'lost' && arrival.onRetry && (
                                <Button type="button" data-testid="player-retry" autoFocus className="mt-6 min-h-11 w-full text-[16px]" onClick={arrival.onRetry}>
                                    {t('arrival.retry')}
                                </Button>
                            )}
                            {arrival.status === 'arriving' && arrival.onStop && (
                                <Button type="button" variant="outline" data-testid="player-stop" className="mt-6 min-h-11 w-full text-[16px]" onClick={arrival.onStop}>
                                    {t('arrival.stop')}
                                </Button>
                            )}
                        </div>
                    </div>
                )}
            </div>

            <div className={cn('flex min-h-[72px] shrink-0 flex-col-reverse gap-1', !tight && 'sm:flex-row sm:items-start sm:justify-between sm:gap-4')} data-testid="player-caption">
                {phase === 'whole' ? (
                    <div className="min-w-0 flex-1">
                        <p aria-hidden className={cn('font-medium text-body-foreground', tight ? 'text-[19px] leading-7' : 'text-[21px] leading-8')}>
                            {t('wholeCaption')}
                        </p>
                        {again.length > 0 && (
                            <div data-testid="ask-again" className="mt-2 flex flex-wrap items-center gap-2">
                                <span className="text-[16px] font-semibold leading-6 text-amber-800 dark:text-amber-300">{t('ask.hearAgainLead')}</span>
                                {again.map((step) => (
                                    <Button key={step} type="button" variant="outline" className={cn('min-h-11 gap-2 text-[16px]', FOCUS)} onClick={() => act({ type: 'jump', step })}>
                                        <RotateCcw aria-hidden className="size-4" />
                                        {t('ask.hearAgain', { name: session.steps[step].name })}
                                    </Button>
                                ))}
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="min-w-0 flex-1">
                        {/* "Your turn" (or what the help is) at the left and "Show the answer" at the right, on one row */}
                        {(ask.turn || ask.lead || ask.canShow) && (
                            <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
                                {ask.turn ? (
                                    <span data-testid="ask-turn" className="inline-block rounded-full bg-blue-700 px-3 py-0.5 text-sm font-semibold text-white dark:bg-blue-400 dark:text-blue-950">
                                        {t('ask.turn')}
                                    </span>
                                ) : ask.lead ? (
                                    <p className="min-w-0 flex-1 basis-40 text-[16px] font-semibold leading-6 text-amber-800 dark:text-amber-300">{t('ask.helpLead')}</p>
                                ) : (
                                    <span />
                                )}
                                {ask.canShow && (
                                    <Button type="button" variant="ghost" data-testid="ask-show" className={cn('-mr-3 min-h-11 shrink-0 gap-2 px-3 text-[16px] underline underline-offset-2', FOCUS)} onClick={() => act({ type: 'showAnswer' })}>
                                        <Eye aria-hidden className="size-4" />
                                        {t('ask.showAnswer')}
                                    </Button>
                                )}
                            </div>
                        )}
                        <p aria-hidden className={cn('font-medium text-body-foreground', tight ? 'text-[19px] leading-7' : 'text-[21px] leading-8')}>
                            {phase === 'ready'
                                ? '\u00a0'
                                : captionWords.map((w, i) => (
                                      <span key={i} className={cn(i >= state.shown && phase === 'telling' && 'invisible', i === state.shown - 1 && phase === 'telling' && BLUE)}>
                                          {w}
                                          {i < captionWords.length - 1 ? ' ' : ''}
                                      </span>
                                  ))}
                        </p>
                        {ask.hint && (
                            <p data-testid="ask-hint" className="mt-1 text-[16px] leading-6 text-muted-foreground">
                                {t(ask.hint === 'again' ? 'ask.hintAgain' : 'ask.hint')}
                            </p>
                        )}
                    </div>
                )}
                {(!tight || showSource) && (
                    <div className={cn('flex shrink-0 items-center', tight ? 'min-h-6' : 'min-h-7')}>
                        {showSource && (
                            <span className={cn('rounded-full px-3 py-0.5 text-sm font-medium', capSource?.source === 'lesson' ? 'bg-info-soft text-info-soft-foreground' : 'bg-muted text-muted-foreground')}>
                                {capSource?.source === 'lesson' ? (capSource.at ? t('fromLesson', { at: capSource.at }) : t('fromLessonPlain')) : tSource('added')}
                            </span>
                        )}
                    </div>
                )}
                <p role="status" className="sr-only">
                    {announcement}
                </p>
            </div>

            {/* the names of the steps are as long as the writer made them: the track takes the width it is given and cuts them, and never asks for more */}
            <nav aria-label={t('steps')} className="[contain:inline-size]">
                <ol ref={trackRef} className="flex gap-2">
                    {steps.map((s, i) => {
                        const current = phase !== 'ready' && phase !== 'whole' && i === stepIndex;
                        if (!s.ready) {
                            // a step the writer has not finished: it shows where it will be, and cannot be opened yet
                            const next = i === timeline.steps.length;
                            return (
                                <li key={i} style={{ flex: `${s.count} 1 0` }} className="min-w-0">
                                    <button type="button" disabled aria-label={t('arrival.stepNotReady', { n: i + 1, total: steps.length, name: s.name })} title={s.name} className="flex min-h-11 w-full cursor-not-allowed flex-col justify-end gap-1.5 rounded-md px-0.5 pb-1 text-left">
                                        <span className="truncate text-sm leading-5 text-muted-foreground/70">{s.name}</span>
                                        <span aria-hidden className="flex h-1.5 gap-0.5">
                                            {Array.from({ length: s.count }, (_, k) => (
                                                <span key={k} className={cn('flex-1 rounded-full bg-border-strong/30', next && 'motion-safe:animate-pulse')} />
                                            ))}
                                        </span>
                                    </button>
                                </li>
                            );
                        }
                        return (
                            <li key={i} style={{ flex: `${s.count} 1 0` }} className="min-w-0">
                                <button
                                    type="button"
                                    aria-current={current ? 'step' : undefined}
                                    aria-label={t('stepLabel', { n: i + 1, total: steps.length, name: s.name }) + (state.results[i] ? `. ${t(state.results[i] === 'first' ? 'ask.answered' : 'ask.again')}` : '')}
                                    title={s.name}
                                    onClick={() => act({ type: 'jump', step: i })}
                                    className={cn('flex min-h-11 w-full flex-col justify-end gap-1.5 rounded-md px-0.5 pb-1 text-left', FOCUS)}
                                >
                                    <span className="flex min-w-0 items-center gap-1">
                                        <span className={cn('truncate text-sm leading-5', current ? 'font-semibold text-body-foreground' : 'text-muted-foreground')}>{s.name}</span>
                                        {state.results[i] && (
                                            <span data-result={state.results[i]} title={t(state.results[i] === 'first' ? 'ask.answered' : 'ask.again')} className={cn('shrink-0', state.results[i] === 'first' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400')}>
                                                {state.results[i] === 'first' ? <Check aria-hidden className="size-4" strokeWidth={3} /> : <RotateCcw aria-hidden className="size-4" />}
                                            </span>
                                        )}
                                    </span>
                                    <span aria-hidden className="flex h-1.5 gap-0.5">
                                        {progress[i].map((p, k) => (
                                            <span key={k} className="relative flex-1 overflow-hidden rounded-full bg-border-strong/60">
                                                <span className={cn('absolute inset-y-0 left-0', p >= 1 ? 'bg-foreground' : 'bg-blue-600 dark:bg-blue-400')} style={{ width: `${Math.round(p * 100)}%` }} />
                                            </span>
                                        ))}
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ol>
            </nav>

            {lostNote && arrival && (
                <div className="flex flex-wrap items-center justify-between gap-2" data-testid="player-lost">
                    <p role="status" className="text-[16px] leading-6 text-body-foreground">
                        {arrival.retrying ? (
                            <b className="font-semibold">{t('arrival.retrying')}</b>
                        ) : (
                            <>
                                <b className="font-semibold">{t(`arrival.${lostNoteKey(arrival)}`)}</b> {t('arrival.lostHint')}
                            </>
                        )}
                    </p>
                    {arrival.onRetry && (
                        <Button type="button" variant="outline" data-testid="player-retry" disabled={arrival.retrying} className={cn('min-h-11 gap-2 text-[16px]', FOCUS)} onClick={arrival.onRetry}>
                            <RotateCcw aria-hidden className="size-4" />
                            {t('arrival.retry')}
                        </Button>
                    )}
                </div>
            )}

            {/* in the final picture there is nothing to press here, so the board has the room */}
            {phase !== 'whole' && (
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                    {(phase === 'telling' || autoOn) && (
                        <>
                            {/* while a step waits to go on by itself the same button stays on the step */}
                            <Button ref={pauseRef} type="button" variant="outline" size="icon" className={cn('size-11 rounded-full', FOCUS)} aria-label={phase === 'telling' && state.paused ? t('play') : t('pause')} title={`${phase === 'telling' && state.paused ? t('play') : t('pause')} (${t('keys')})`} onClick={pressPause}>
                                {phase === 'telling' && state.paused ? <Play aria-hidden /> : <Pause aria-hidden />}
                            </Button>
                            {phase === 'telling' && (
                                <Button type="button" variant="outline" className={cn('min-h-11 min-w-12 rounded-full px-3 text-[16px] tabular-nums', FOCUS)} aria-label={t('speed', { speed: state.speed })} onClick={() => act({ type: 'faster' })}>
                                    {state.speed}×
                                </Button>
                            )}
                        </>
                    )}
                    {getVoice && (phase === 'telling' || phase === 'ended') && (
                        <GetVoiceButton
                            label={reading.downloading ? tReading('downloading', { percent: reading.percent }) : tReading('get')}
                            percent={reading.percent}
                            downloading={reading.downloading}
                            onClick={() => void reading.model.store.open()}
                            iconOnly={(tight && ask.active) || countRow.voiceIcon}
                        />
                    )}
                    {hasVoice && (phase === 'telling' || phase === 'ended') && (
                        <Button type="button" variant="outline" size="icon" data-testid="player-voice" aria-busy={reading.waiting || undefined} className={cn('size-11 rounded-full', FOCUS)} aria-label={silent ? t('voiceOn') : t('voiceMute')} title={reading.waiting && !silent ? tReading('making') : silent ? t('voiceOn') : t('voiceMute')} onClick={() => {
                                if (muted) {
                                    voiceSource?.retry();
                                    reading.retry();
                                    setMuted(false);
                                } else if (silent) reading.retry();
                                else setMuted(true);
                            }}>
                            {reading.waiting && !silent ? <Loader2 aria-hidden className="animate-spin motion-reduce:animate-none" /> : silent ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
                        </Button>
                    )}
                    {questions && (phase === 'telling' || phase === 'ended') && (
                        <Button type="button" variant="outline" size="icon" data-testid="player-questions" aria-pressed={questionsOn} className={cn('size-11 rounded-full', FOCUS, questionsOn && 'border-blue-600 text-blue-700 dark:border-blue-400 dark:text-blue-300')} aria-label={t('ask.toggle')} title={t('ask.toggle')} onClick={() => setQuestionsOn(!questionsOn)}>
                            <CircleHelp aria-hidden />
                        </Button>
                    )}
                </div>
                {(phase === 'telling' || phase === 'ended') && (
                    <div className="flex flex-wrap items-center gap-2">
                        {phase === 'ended' && (
                            <Button type="button" variant="outline" data-testid="player-again" aria-label={againIcon ? t('again') : undefined} title={againIcon ? t('again') : undefined} className={cn('min-h-11 gap-2 text-[16px]', FOCUS, againIcon && 'min-w-11 px-3')} onClick={() => act({ type: 'again' })}>
                                <RotateCcw aria-hidden className="size-4" />
                                {!againIcon && t('again')}
                            </Button>
                        )}
                        {waiting ? (
                            // the learner asked for the next step and it is not written yet: it plays when it is
                            <p role="status" data-testid="player-waiting" className="max-w-xs text-[16px] leading-6 text-body-foreground">
                                <b className="font-semibold">{t('arrival.waiting')}</b> {t('arrival.waitingHint')}
                            </p>
                        ) : (
                            // the same button all the way: outlined while the tutor tells, solid when the step has ended
                            <>
                                {reduced && auto.stage === 'count' && !heldAuto && auto.left > 0 && <SecondsLeft text={t('autoNext.left', { seconds: auto.left })} />}
                                <Button ref={primaryRef} type="button" variant={phase === 'ended' ? 'default' : 'outline'} data-testid="player-next" aria-label={next.full} title={next.full} className={cn('relative min-h-11 gap-2 overflow-hidden text-[16px]', FOCUS)} onClick={() => act({ type: 'next' })}>
                                    {/* the countdown runs across the button as a calm fill: the label stays, so the button keeps its width */}
                                    {!reduced && auto.stage === 'count' && !heldAuto && <NextFill run={auto.run} />}
                                    <span className="relative inline-flex items-center gap-2">
                                        {next.short}
                                        <ArrowRight aria-hidden className="size-4" />
                                    </span>
                                </Button>
                            </>
                        )}
                    </div>
                )}
            </div>
            )}

            {trial && <ReadingVoiceDialog model={reading.model} windows={{ en: false, vi: false }} />}

            <section aria-label={t('onBoard')} className="sr-only">
                <ul>
                    {onBoard.map((line, i) => (
                        <li key={i}>{line}</li>
                    ))}
                </ul>
            </section>
        </section>
    );
};

export default Player;
