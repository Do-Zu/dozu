import { canShowAnswer, canTap, type PlayerState, type Timeline } from './engine';
import type { Question } from './questions';

/**
 * What the page shows for the question of the step that is told: which parts can be tapped, which carry a mark and what it
 * says, and which lines of text go with it. Pure: it only reads what the engine decided (docs/whiteboard-step-questions.md).
 */

/**
 * How a part looks. `open`: can be tapped. `miss`: tapped wrongly, marked "Not this one". `right`: the answer, tapped. `answer`:
 * the answer, shown because it was missed twice or asked for. `tried`: tapped wrongly before, and waits for the one more try without
 * being open to a tap. `locked`: in play, but not for a tap now.
 */
export type PartStatus = 'open' | 'tried' | 'miss' | 'right' | 'answer' | 'locked';

export interface AskPart {
    id: string;
    name: string;
    status: PartStatus;
    /** The mark next to a part, as a word (so colour is never the only sign). Not for `open` and `locked`. */
    mark?: 'miss' | 'right' | 'answer';
}

export interface AskView {
    /** A question is in play at this step: the parts are outlined and framed, and the drawing tools give way. */
    active: boolean;
    /** The parts wait for a tap. */
    tappable: boolean;
    parts: AskPart[];
    /** The line under the question: where to tap (first try, or the one more try), and nothing after the answer. */
    hint: 'first' | 'again' | null;
    /** "Not this one. Here is the part that helps:" while the sentence that helps is told. */
    lead: boolean;
    /** "Your turn" while the question waits or is told. */
    turn: boolean;
    /** "Show the answer" is offered. */
    canShow: boolean;
    /** The reason is on show: the answer is marked and nothing more can be tapped. */
    done: boolean;
}

export const NO_ASK: AskView = { active: false, tappable: false, parts: [], hint: null, lead: false, turn: false, canShow: false, done: false };

const questionAt = (tl: Timeline, state: PlayerState): Question | undefined => {
    const here = tl.sentences[state.g];
    return here && state.phase !== 'ready' && state.phase !== 'whole' ? tl.questions[here.step] : undefined;
};

/** The question in play at the step that is told, or undefined while the step is still telling its sentences. */
export const questionInPlay = (tl: Timeline, state: PlayerState): Question | undefined => (state.beat === 'sentence' ? undefined : questionAt(tl, state));

export function askView(tl: Timeline, state: PlayerState): AskView {
    const question = questionInPlay(tl, state);
    if (!question) return NO_ASK;
    const tappable = canTap(tl, state);
    const done = state.beat === 'why';
    const parts: AskPart[] = question.parts.map((part): AskPart => {
        const base = { id: part.id, name: part.name };
        if (state.beat === 'help' && part.id === state.miss) return { ...base, status: 'miss', mark: 'miss' };
        if (done) {
            if (part.id === question.answer) return state.result === 'right' ? { ...base, status: 'right', mark: 'right' } : { ...base, status: 'answer', mark: 'answer' };
            if (part.id === state.picked) return { ...base, status: 'miss', mark: 'miss' };
            return { ...base, status: 'locked' };
        }
        if (tappable && part.id === state.tried) return { ...base, status: 'tried' };
        return { ...base, status: tappable ? 'open' : 'locked' };
    });
    return {
        active: true,
        tappable,
        parts,
        hint: state.beat === 'ask' ? (state.tries > 0 ? 'again' : 'first') : null,
        lead: state.beat === 'help',
        turn: state.beat === 'ask',
        canShow: canShowAnswer(tl, state),
        done,
    };
}
