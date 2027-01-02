import { describe, expect, it } from 'vitest';
import { askView, NO_ASK, questionInPlay } from '../askView';
import { initialState, makeTimeline, reduce, type Action, type PlayerState, type Timeline } from '../engine';
import type { Question } from '../questions';
import type { Session } from '../types';

const place = (id: string, name: string) => ({ type: 'place' as const, id, shape: 'box', icon: '', name });
const sentence = (say: string, moves: Session['steps'][number]['sentences'][number]['moves'] = []) => ({ say, source: 'added' as const, at: '', moves });
const session: Session = {
    title: 'Test',
    steps: [
        { name: 'One', sentences: [sentence('a b c', [place('a', 'Alpha')]), sentence('d e', [place('b', 'Beta'), place('c', 'Gamma')])] },
        { name: 'Two', sentences: [sentence('f g h i', [place('d', 'Delta')])] },
    ],
};
const parts = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase() }));
const q1: Question = { ask: 'Which one now', answer: 'b', why: 'Because beta is so', help: { step: 1, sentence: 1 }, parts };
const tl = makeTimeline(session, false, [q1, undefined]);
const run = (actions: Action[], from: PlayerState = initialState(), t: Timeline = tl): PlayerState => actions.reduce((s, a) => reduce(t, s, a), from);
const told = run([{ type: 'start' }, { type: 'finish' }, { type: 'finish' }]);
const open = run([{ type: 'words', shown: 99 }, { type: 'finish' }], told);
const status = (s: PlayerState) => Object.fromEntries(askView(tl, s).parts.map((p) => [p.id, p.status + (p.mark ? `:${p.mark}` : '')]));

describe('what the page shows for a question', () => {
    it('shows nothing while the sentences of the step are told, and for a step without a question', () => {
        expect(askView(tl, run([{ type: 'start' }]))).toBe(NO_ASK);
        expect(questionInPlay(tl, run([{ type: 'start' }]))).toBeUndefined();
        expect(askView(tl, initialState())).toBe(NO_ASK);
        const two = run([{ type: 'jump', step: 1 }]);
        expect(askView(tl, two)).toBe(NO_ASK);
    });

    it('while the question is told, the parts are outlined and can be tapped, with "Your turn" and where to tap', () => {
        const view = askView(tl, told);
        expect(view).toMatchObject({ active: true, tappable: true, turn: true, hint: 'first', lead: false, canShow: true, done: false });
        expect(status(told)).toEqual({ a: 'open', b: 'open', c: 'open' });
    });

    it('can still be answered while paused, as the line under the question says', () => {
        const paused = run([{ type: 'togglePause' }], told);
        expect(askView(tl, paused)).toMatchObject({ active: true, tappable: true, hint: 'first', canShow: true });
        expect(status(paused)).toEqual({ a: 'open', b: 'open', c: 'open' });
    });

    it('a wrong tap marks that part "Not this one" while the help is told, and nothing else can be tapped', () => {
        const missed = run([{ type: 'tap', id: 'a' }], open);
        expect(askView(tl, missed)).toMatchObject({ lead: true, turn: false, hint: null, canShow: true, tappable: false });
        expect(status(missed)).toEqual({ a: 'miss:miss', b: 'locked', c: 'locked' });
    });

    it('after the help the marks are cleared and there is one more try', () => {
        const again = run([{ type: 'tap', id: 'a' }, { type: 'finish' }], open);
        expect(askView(tl, again)).toMatchObject({ hint: 'again', lead: false, tappable: true });
        expect(status(again)).toEqual({ a: 'tried', b: 'open', c: 'open' });
    });

    it('a right tap marks the answer "You got it", and nothing more can be tapped', () => {
        const right = run([{ type: 'tap', id: 'b' }], open);
        expect(askView(tl, right)).toMatchObject({ done: true, canShow: false, tappable: false, hint: null });
        expect(status(right)).toEqual({ a: 'locked', b: 'right:right', c: 'locked' });
    });

    it('a second miss shows the answer and keeps the wrong part marked', () => {
        const twice = run([{ type: 'tap', id: 'a' }, { type: 'finish' }, { type: 'tap', id: 'c' }], open);
        expect(status(twice)).toEqual({ a: 'locked', b: 'answer:answer', c: 'miss:miss' });
    });

    it('"Show the answer" marks the answer and no wrong part', () => {
        expect(status(run([{ type: 'showAnswer' }], open))).toEqual({ a: 'locked', b: 'answer:answer', c: 'locked' });
    });

    it('the answer stays marked after the reason was told and the step ended', () => {
        const ended = run([{ type: 'tap', id: 'b' }, { type: 'finish' }], open);
        expect(ended.phase).toBe('ended');
        expect(status(ended)).toEqual({ a: 'locked', b: 'right:right', c: 'locked' });
    });

    it('hearing the step again starts over without marks', () => {
        const again = run([{ type: 'tap', id: 'b' }, { type: 'finish' }, { type: 'again' }], open);
        expect(askView(tl, again)).toBe(NO_ASK);
    });
});
