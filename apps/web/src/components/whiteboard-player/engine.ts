import type { Move, Sentence, Session } from './types';

/**
 * The playback engine: which sentence, which word, playing or paused, the end of a step, the whole picture. It is pure
 * (no React, no timer, no clock). Whatever tells the words, a timer or a voice, only sends `words` and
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
    /**
     * More steps may still come: the session is being written while it is told. The sentences it has keep their numbers when steps are
     * added after them, so a place in a shorter timeline is the same place in a longer one.
     */
    more: boolean;
}

export const makeTimeline = (session: Session, more = false): Timeline => {
    const sentences: FlatSentence[] = [];
    const steps: Timeline['steps'] = [];
    session.steps.forEach((step, stepIndex) => {
        const first = sentences.length;
        step.sentences.forEach((sentence, index) => sentences.push({ g: sentences.length, step: stepIndex, index, sentence, words: wordsOf(sentence.say) }));
        steps.push({ first, last: sentences.length - 1 });
    });
    return { sentences, steps, more };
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
    /** The learner asked for the next step at the end of the last one there is, and it has not arrived: it starts when it does. */
    waiting: boolean;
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
    /** The timeline has grown (a step arrived), or no more steps are coming. */
    | { type: 'arrived' }
    | { type: 'whole' };

export const initialState = (): PlayerState => ({ phase: 'ready', paused: false, g: 0, shown: 0, speed: 1, waiting: false });

const nearestSpeed = (speed: number): number => SPEEDS.reduce((best, s) => (Math.abs(s - speed) < Math.abs(best - speed) ? s : best), SPEEDS[0] as number);

export const reduce = (tl: Timeline, state: PlayerState, action: Action): PlayerState => {
    if (tl.sentences.length === 0) return state;
    const here = tl.sentences[state.g];
    const startOf = (step: number): PlayerState => ({ ...state, phase: 'telling', paused: false, g: tl.steps[step].first, shown: 0, waiting: false });
    const whole = (): PlayerState => {
        const last = tl.sentences[tl.sentences.length - 1];
        return { ...state, phase: 'whole', paused: false, g: last.g, shown: last.words.length, waiting: false };
    };
    // the end of the last step there is, while more may come: the tutor stands there and the learner is told the next one is not ready
    const wait = (): PlayerState => ({ ...state, phase: 'ended', paused: false, g: tl.steps[here.step].last, shown: tl.sentences[tl.steps[here.step].last].words.length, waiting: true });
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
            if (here.step + 1 < tl.steps.length) return startOf(here.step + 1);
            return tl.more ? wait() : whole();
        }
        case 'arrived': {
            if (!state.waiting || state.phase !== 'ended') return state;
            if (here.step + 1 < tl.steps.length) return startOf(here.step + 1);
            return tl.more ? state : whole();
        }
        case 'again':
            return state.phase === 'telling' || state.phase === 'ended' ? startOf(here.step) : state;
        case 'jump':
            return Number.isInteger(action.step) && action.step >= 0 && action.step < tl.steps.length ? startOf(action.step) : state;
        case 'whole':
            // there is no whole picture of a session that is not all there yet
            return tl.more ? state : whole();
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

/** When a move of a sentence plays, in words shown: `start` is the word at which it starts. A picture opens large and lands (shrinks into its place) at `land`. */
export interface MoveTime {
    start: number;
    land?: number;
}

/**
 * Spreads the moves of a sentence over its words: the first starts at once, the others one after the other. A picture
 * takes the first half of the sentence to be seen large; what comes after it starts when it has landed, and what comes
 * before it fits into the first third. All of it depends on the words alone, so the board follows from the position.
 */
export const moveTimes = (words: number, moves: Move[]): MoveTime[] => {
    const count = moves.length;
    if (count === 0) return [];
    const cap = (v: number): number => Math.max(0, Math.min(words, v));
    const p = moves.findIndex((m) => m.type === 'picture');
    if (p < 0) return moves.map((_, i) => ({ start: cap(i === 0 ? 0 : Math.ceil((words * i) / count)) }));
    const early = Math.ceil(words * 0.3);
    const pictureStart = p === 0 ? 0 : cap(early);
    const land = cap(Math.max(pictureStart + 1, Math.ceil(words * 0.6)));
    const after = count - p - 1;
    return moves.map((_, i) => {
        if (i < p) return { start: cap(Math.ceil((early * i) / p)) };
        if (i === p) return { start: pictureStart, land };
        return { start: cap(land + Math.ceil(((words - land) * (i - p - 1)) / Math.max(1, after))) };
    });
};
