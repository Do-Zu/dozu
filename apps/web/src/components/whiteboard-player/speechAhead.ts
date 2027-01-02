import { beatText, type PlayerState, type Timeline } from './engine';

/**
 * What the reading voice makes at each moment: the text told now, and what may be told next, in the order it is most likely to be
 * needed. The texts are the very strings the player gives the word source (`beatText`, or the sentence), or the cache of the voice
 * would not find them. Pure: it follows what the engine does.
 *
 * - A sentence: it, and the following one. The last sentence of a step that has a question: the question comes next, not the first
 *   sentence of the next step.
 * - The question, told or waiting: the reason (after a right tap, or the answer shown), then the sentence that helps (after a wrong
 *   tap). After a wrong tap the question is not told again, so only the reason is left.
 * - The sentence that helps, told again: the reason, for the one more try ends with a tap.
 * - The reason: the first sentence of the next step.
 * - Nothing is told while the tutor waits (`ended`): only what may come.
 */
export interface SpeechAhead {
    /** The text being told, when something is (a step that has ended tells nothing). */
    now: string | undefined;
    /** What may be told next, most likely first, and never the same text twice. */
    next: string[];
}

const unique = (texts: Array<string | undefined>, not: string | undefined): string[] => texts.filter((t, i): t is string => t !== undefined && t !== not && texts.indexOf(t) === i);

export const speechAhead = (tl: Timeline, state: PlayerState): SpeechAhead => {
    const here = tl.sentences[state.g];
    if (!here || state.phase === 'whole') return { now: undefined, next: [] };
    if (state.phase === 'ready') return { now: tl.sentences[0]?.sentence.say, next: [] };
    const telling = state.phase === 'telling';
    const question = tl.questions[here.step];
    const told = (beat: PlayerState['beat']) => beatText(tl, { ...state, beat });
    const following = tl.sentences[state.g + 1]?.sentence.say;

    if (!question || state.beat === 'sentence') {
        const lastOfStep = state.g === tl.steps[here.step].last;
        const now = telling ? here.sentence.say : undefined;
        return { now, next: unique([question && lastOfStep ? told('ask') : following], now) };
    }
    const now = telling ? told(state.beat) : undefined;
    switch (state.beat) {
        case 'ask':
            // a wrong tap tells the help and then waits again: the question is not told a second time
            return { now, next: unique([told('why'), state.tries > 0 ? undefined : told('help')], now) };
        case 'help':
            return { now, next: unique([told('why')], now) };
        default:
            return { now, next: unique([following], now) };
    }
};

/** What is told, as one thing: a sentence of the step, or (after it) the question, the help or the reason of that step, which all share the `g` of its last sentence. */
export const toldKey = (state: Pick<PlayerState, 'g' | 'beat'>): string => `${state.g}:${state.beat}`;
