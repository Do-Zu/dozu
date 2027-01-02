import { describe, expect, it } from 'vitest';
import { askView } from '../askView';
import { initialState, makeTimeline, reduce, type Action, type PlayerState, type Timeline } from '../engine';
import type { Question } from '../questions';
import type { Session } from '../types';

/**
 * The part that was tapped wrongly is remembered, so that the second try knows it: it is marked as tried, cannot be tapped, and
 * does not use up the last try. It is forgotten when the step begins again or another step begins.
 */

const place = (id: string, name: string) => ({ type: 'place' as const, id, shape: 'box', icon: '', name });
const sentence = (say: string, moves: Session['steps'][number]['sentences'][number]['moves'] = []) => ({ say, source: 'added' as const, at: '', moves });
const session: Session = {
    title: 'Test',
    steps: [
        { name: 'One', sentences: [sentence('a b c', [place('a', 'Alpha')]), sentence('d e', [place('b', 'Beta'), place('c', 'Gamma')])] },
        { name: 'Two', sentences: [sentence('f g h i', [place('d', 'Delta')])] },
    ],
};
const parts = (...ids: string[]) => ids.map((id) => ({ id, name: id }));
const q1: Question = { ask: 'Which one now', answer: 'b', why: 'Because beta is so', help: { step: 1, sentence: 1 }, parts: parts('a', 'b', 'c') };
const tl: Timeline = makeTimeline(session, false, [q1, undefined]);
const run = (actions: Action[], from: PlayerState = initialState()): PlayerState => actions.reduce((s, a) => reduce(tl, s, a), from);
const waiting = () => run([{ type: 'start' }, { type: 'finish' }, { type: 'finish' }, { type: 'finish' }]);
const missed = () => run([{ type: 'tap', id: 'a' }], waiting());
const second = () => run([{ type: 'finish' }], missed());
const status = (s: PlayerState) => Object.fromEntries(askView(tl, s).parts.map((p) => [p.id, p.status]));

describe('the part that was tried', () => {
    it('is remembered when a wrong tap starts the help, and is the part that is marked while the help is told', () => {
        const s = missed();
        expect([s.beat, s.miss, s.tried, s.tries]).toEqual(['help', 'a', 'a', 1]);
    });

    it('is still known for the second try, when the help is told and the mark is gone', () => {
        const s = second();
        expect([s.phase, s.beat, s.miss, s.tried, s.tries]).toEqual(['ended', 'ask', undefined, 'a', 1]);
        expect(status(s)).toEqual({ a: 'tried', b: 'open', c: 'open' });
    });

    it('cannot be tapped again: nothing changes, and the last try is not used up', () => {
        const s = second();
        expect(run([{ type: 'tap', id: 'a' }], s)).toBe(s);
        const still = run([{ type: 'tap', id: 'a' }, { type: 'tap', id: 'a' }], s);
        expect([still.beat, still.tries, still.result]).toEqual(['ask', 1, undefined]);
        // the part that answers can still be tapped after that
        expect(run([{ type: 'tap', id: 'b' }], still).result).toBe('right');
    });

    it('does not stop another wrong part, which is the second miss: the answer is shown with the reason', () => {
        const s = run([{ type: 'tap', id: 'c' }], second());
        expect([s.beat, s.result, s.picked]).toEqual(['why', 'shown', 'c']);
    });

    it('is a part that cannot be tapped before the help has ended as well (the help is told and nothing is open)', () => {
        const s = missed();
        expect(run([{ type: 'tap', id: 'a' }], s)).toBe(s);
    });

    it('is forgotten when the step is told again, and when another step begins, by Next or a jump', () => {
        for (const action of [{ type: 'again' }, { type: 'next' }, { type: 'jump', step: 0 }, { type: 'jump', step: 1 }] as Action[]) {
            expect(run([action], second()).tried, action.type).toBeUndefined();
        }
    });

    it('is forgotten after the reason, so the same step told again starts clean', () => {
        const done = run([{ type: 'showAnswer' }], second());
        expect(run([{ type: 'again' }], done).tried).toBeUndefined();
        expect(status(run([{ type: 'again' }, { type: 'finish' }, { type: 'finish' }, { type: 'finish' }], done))).toEqual({ a: 'open', b: 'open', c: 'open' });
    });

    it('is nothing at the start, and for a step whose answer is shown on request', () => {
        expect(initialState().tried).toBeUndefined();
        expect(run([{ type: 'showAnswer' }], waiting()).tried).toBeUndefined();
    });

    it('is shown in the reason as a part that was not the answer, not as open', () => {
        const done = run([{ type: 'tap', id: 'b' }], second());
        expect(status(done)).toEqual({ a: 'locked', b: 'right', c: 'locked' });
    });
});
