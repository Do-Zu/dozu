import type { Move, Sentence, Session } from './types';

/**
 * The playback engine: which sentence, which word, playing or paused, the end of a step, the whole picture. It is pure
 * (no React, no timer, no clock). Whatever tells the words, a timer now and a voice later, only sends `words` and
 * `finish`; the board at any moment follows from the session and the position alone (`scene.ts`), so jumping, telling
 * a step again and reopening a session always give the same board.
 */

export const SPEEDS = [0.75, 1, 1.25, 1.5] as const;

export const wordsOf = (say: string): string[] => say.split(/\s+/).filter(Boolean);

export interface FlatSentence {
    /** Its number among all the sentences of the session. */
    g: number;
    step: number;
    /** Its number inside its step. */
    index: number;
    sentence: Sentence;
    words: string[];
}

export interface Timeline {
    sentences: FlatSentence[];
    /** The first and the last sentence (`g`) of each step. */
    steps: { first: number; last: number }[];
}

export const makeTimeline = (session: Session): Timeline => {
    const sentences: FlatSentence[] = [];
    const steps: Timeline['steps'] = [];
    session.steps.forEach((step, stepIndex) => {
        const first = sentences.length;
        step.sentences.forEach((sentence, index) => sentences.push({ g: sentences.length, step: stepIndex, index, sentence, words: wordsOf(sentence.say) }));
        steps.push({ first, last: sentences.length - 1 });
    });
    return { sentences, steps };
};

/** `ready`: waiting for the learner to start. `telling`: a sentence is being told (or is paused). `ended`: a step is over and the tutor waits. `whole`: the whole picture. */
export type Phase = 'ready' | 'telling' | 'ended' | 'whole';

export interface PlayerState {
    phase: Phase;
    paused: boolean;
    /** The sentence being told, or the last one told. */
    g: number;
    /** How many of its words are shown. */
    shown: number;
    speed: number;
}

export type Action =
    | { type: 'start' }
    /** The source of words says how many words are now shown. */
    | { type: 'words'; shown: number }
    /** The source of words says the sentence is over, and the board has had its time. */
    | { type: 'finish' }
    | { type: 'pause' }
    | { type: 'resume' }
    | { type: 'togglePause' }
    | { type: 'speed'; speed: number }
    | { type: 'faster' }
    | { type: 'next' }
    | { type: 'again' }
    | { type: 'jump'; step: number }
    | { type: 'whole' };

export const initialState = (): PlayerState => ({ phase: 'ready', paused: false, g: 0, shown: 0, speed: 1 });

const nearestSpeed = (speed: number): number => SPEEDS.reduce((best, s) => (Math.abs(s - speed) < Math.abs(best - speed) ? s : best), SPEEDS[0] as number);

export const reduce = (tl: Timeline, state: PlayerState, action: Action): PlayerState => {
    if (tl.sentences.length === 0) return state;
    const here = tl.sentences[state.g];
    const startOf = (step: number): PlayerState => ({ ...state, phase: 'telling', paused: false, g: tl.steps[step].first, shown: 0 });
    const whole = (): PlayerState => {
        const last = tl.sentences[tl.sentences.length - 1];
        return { ...state, phase: 'whole', paused: false, g: last.g, shown: last.words.length };
    };
    switch (action.type) {
        case 'start':
            return state.phase === 'ready' ? { ...state, phase: 'telling', g: 0, shown: 0, paused: false } : state;
        case 'words':
            if (state.phase !== 'telling' || state.paused) return state;
            return { ...state, shown: Math.max(state.shown, Math.min(here.words.length, Math.max(0, Math.floor(action.shown)))) };
        case 'finish': {
            if (state.phase !== 'telling' || state.paused) return state;
            if (state.g >= tl.steps[here.step].last) return { ...state, phase: 'ended', shown: here.words.length };
            return { ...state, g: state.g + 1, shown: 0 };
        }
        case 'pause':
            return state.phase === 'telling' ? { ...state, paused: true } : state;
        case 'resume':
            return state.phase === 'telling' ? { ...state, paused: false } : state;
        case 'togglePause':
            if (state.phase === 'telling') return { ...state, paused: !state.paused };
            if (state.phase === 'ended') return startOf(here.step);
            if (state.phase === 'whole') return startOf(0);
            return state;
        case 'speed':
            return { ...state, speed: nearestSpeed(action.speed) };
        case 'faster': {
            const i = SPEEDS.indexOf(state.speed as (typeof SPEEDS)[number]);
            return { ...state, speed: SPEEDS[(i + 1) % SPEEDS.length] };
        }
        case 'next': {
            if (state.phase === 'ready') return reduce(tl, state, { type: 'start' });
            if (state.phase !== 'telling' && state.phase !== 'ended') return state;
            return here.step + 1 < tl.steps.length ? startOf(here.step + 1) : whole();
        }
        case 'again':
            return state.phase === 'telling' || state.phase === 'ended' ? startOf(here.step) : state;
        case 'jump':
            return Number.isInteger(action.step) && action.step >= 0 && action.step < tl.steps.length ? startOf(action.step) : state;
        case 'whole':
            return whole();
    }
};

/** Where the board is: the sentence (-1 before the first), how many of its words are shown, and whether the tutor is calm (a step has ended, or it is the whole picture). */
export interface Position {
    g: number;
    shown: number;
    calm: boolean;
}

export const position = (_tl: Timeline, state: PlayerState): Position =>
    state.phase === 'ready' ? { g: -1, shown: 0, calm: false } : { g: state.g, shown: state.shown, calm: state.phase === 'ended' || state.phase === 'whole' };

/** For each step, how much of each of its sentences has been told, from 0 to 1. */
export const stepProgress = (tl: Timeline, state: PlayerState): number[][] => {
    const done = state.phase === 'whole';
    const started = state.phase !== 'ready';
    return tl.steps.map((range) => {
        const out: number[] = [];
        for (let g = range.first; g <= range.last; g++) {
            const n = tl.sentences[g].words.length;
            if (done) out.push(1);
            else if (!started || g > state.g) out.push(0);
            else if (g < state.g || state.phase === 'ended') out.push(1);
            else out.push(n === 0 ? 1 : Math.min(1, state.shown / n));
        }
        return out;
    });
};

/** How long a move takes to play out on the board, in ms. */
export const MOVE_MS: Record<Move['type'], number> = {
    place: 500,
    connect: 900,
    send: 1400,
    search: 1800,
    keep: 900,
    compare: 1300,
    write: 900,
    mark: 1000,
    picture: 2600,
};

/** How long after its last word a sentence stays, at normal speed, so that its moves can finish. A voice, when there is one, waits for the same. */
export const settleMs = (sentence: Pick<Sentence, 'moves'>): number => {
    const play = sentence.moves.reduce((sum, m) => sum + MOVE_MS[m.type], 0);
    return Math.min(6000, 700 + Math.round(play * 0.6));
};

/** The word at which the move with this number starts, among `count` moves of a sentence of `words` words. The first starts at once. */
export const moveStartWord = (words: number, count: number, index: number): number => (index <= 0 || count <= 1 ? 0 : Math.ceil((words * index) / count));
