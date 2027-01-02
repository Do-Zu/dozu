import { describe, expect, it } from 'vitest';
import { AUTO_NEXT_MS, autoNext, QUESTION_HOLD_MS, questionsSettled } from '../autoNext';
import { initialState, makeTimeline, reduce, type Action, type PlayerState, type Timeline } from '../engine';
import type { Question } from '../questions';
import type { Session } from '../types';

/** What a step that ends without a question does: nothing, wait for a question that may come, or count down. */

const sentence = (say: string) => ({ say, source: 'added' as const, at: '', moves: [] });
const session: Session = {
    title: 'Test',
    steps: [
        { name: 'One', sentences: [sentence('a b'), sentence('c d')] },
        { name: 'Two', sentences: [sentence('e f')] },
        { name: 'Three', sentences: [sentence('g h')] },
    ],
};
const question: Question = { ask: 'Which one', answer: 'a', why: 'Because', help: { step: 1, sentence: 1 }, parts: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] };

const plain = makeTimeline(session);
const asking = makeTimeline(session, false, [undefined, question, undefined]);
const arriving = makeTimeline({ ...session, steps: session.steps.slice(0, 2) }, true);

const run = (tl: Timeline, actions: Action[], from: PlayerState = initialState()): PlayerState => actions.reduce((s, a) => reduce(tl, s, a), from);
/** Step `step` (from 0) told to its end. */
const endOf = (tl: Timeline, step: number): PlayerState => run(tl, [{ type: 'jump', step }, ...Array.from({ length: tl.steps[step].last - tl.steps[step].first + 1 }, () => ({ type: 'finish' }) as Action)], run(tl, [{ type: 'start' }]));
const free = { settled: true, stayed: false, lostHere: false };

describe('the constants', () => {
    it('are 5 seconds to go on, and at most 15 to wait for a question', () => {
        expect(AUTO_NEXT_MS).toBe(5000);
        expect(QUESTION_HOLD_MS).toBe(15000);
    });
});

describe('a step without a question', () => {
    it('counts down once it has ended', () => {
        const state = endOf(plain, 0);
        expect(state.phase).toBe('ended');
        expect(autoNext({ timeline: plain, state, ...free })).toBe('count');
    });

    it('is off while the step is told, paused, or before the start', () => {
        const telling = run(plain, [{ type: 'start' }]);
        expect(autoNext({ timeline: plain, state: telling, ...free })).toBe('off');
        expect(autoNext({ timeline: plain, state: run(plain, [{ type: 'pause' }], telling), ...free })).toBe('off');
        expect(autoNext({ timeline: plain, state: initialState(), ...free })).toBe('off');
    });

    it('is off in the whole picture', () => {
        expect(autoNext({ timeline: plain, state: run(plain, [{ type: 'whole' }]), ...free })).toBe('off');
    });

    it('goes on from the last step there is (Next goes to the whole picture), as Next does', () => {
        const state = endOf(plain, 2);
        expect(autoNext({ timeline: plain, state, ...free })).toBe('count');
        expect(reduce(plain, state, { type: 'next' }).phase).toBe('whole');
    });

    it('goes on from the last ready step while more is written: it waits for the step, as Next does', () => {
        const state = endOf(arriving, 1);
        expect(autoNext({ timeline: arriving, state, ...free })).toBe('count');
        const after = reduce(arriving, state, { type: 'next' });
        expect(after.waiting).toBe(true);
        // and then nothing counts: it is waiting for the step
        expect(autoNext({ timeline: arriving, state: after, ...free })).toBe('off');
    });

    it('does not go on when the learner stayed', () => {
        expect(autoNext({ timeline: plain, state: endOf(plain, 0), ...free, stayed: true })).toBe('off');
    });

    it('does not go on from the last step of an explanation that was lost: the learner decides', () => {
        expect(autoNext({ timeline: plain, state: endOf(plain, 2), ...free, lostHere: true })).toBe('off');
    });

    it('does what Next does: the same step is the one after it', () => {
        const state = endOf(plain, 0);
        expect(reduce(plain, state, { type: 'next' })).toMatchObject({ phase: 'telling', g: plain.steps[1].first });
    });
});

describe('a step with a question never goes on by itself', () => {
    it('is off while the question waits', () => {
        const state = endOf(asking, 1);
        expect(state.phase).toBe('telling');
        expect(state.beat).toBe('ask');
        const waits = run(asking, [{ type: 'finish' }], state);
        expect(waits).toMatchObject({ phase: 'ended', beat: 'ask' });
        expect(autoNext({ timeline: asking, state: waits, ...free })).toBe('off');
    });

    it('is off in the help and after the reason', () => {
        const waits = run(asking, [{ type: 'finish' }], endOf(asking, 1));
        const help = run(asking, [{ type: 'tap', id: 'b' }], waits);
        expect(help.beat).toBe('help');
        expect(autoNext({ timeline: asking, state: help, ...free })).toBe('off');
        const why = run(asking, [{ type: 'tap', id: 'a' }, { type: 'finish' }], waits);
        expect(why).toMatchObject({ phase: 'ended', beat: 'why' });
        expect(autoNext({ timeline: asking, state: why, ...free })).toBe('off');
        const shown = run(asking, [{ type: 'showAnswer' }, { type: 'finish' }], waits);
        expect(autoNext({ timeline: asking, state: shown, ...free })).toBe('off');
    });

    it('is off even in the moment before the question opens (it exists, the step ended)', () => {
        // the step ended without a question, then the question arrived: the timeline has it before the engine has taken it in
        const ended = endOf(plain, 1);
        expect(autoNext({ timeline: plain, state: ended, ...free })).toBe('count');
        expect(autoNext({ timeline: asking, state: ended, ...free })).toBe('off');
        expect(reduce(asking, ended, { type: 'sync' })).toMatchObject({ beat: 'ask' });
    });

    it('a step after it, without a question, counts down', () => {
        expect(autoNext({ timeline: asking, state: endOf(asking, 2), ...free })).toBe('count');
    });
});

describe('a question that may still come', () => {
    it('holds while it may come, and counts down when it cannot', () => {
        const state = endOf(plain, 0);
        expect(autoNext({ timeline: plain, state, ...free, settled: false })).toBe('hold');
        expect(autoNext({ timeline: plain, state, ...free, settled: true })).toBe('count');
    });

    it('holds nothing when the step ended waiting for the next step to be written', () => {
        const after = reduce(arriving, endOf(arriving, 1), { type: 'next' });
        expect(autoNext({ timeline: arriving, state: after, ...free, settled: false })).toBe('off');
    });

    it('holds still when the learner stayed, and not when the step has its question', () => {
        expect(autoNext({ timeline: plain, state: endOf(plain, 0), ...free, settled: false, stayed: true })).toBe('off');
        expect(autoNext({ timeline: asking, state: run(asking, [{ type: 'finish' }], endOf(asking, 1)), ...free, settled: false })).toBe('off');
    });
});

describe('when a question may still come for a step', () => {
    const q = question;
    it('does not, when questions are not asked for at all', () => {
        expect(questionsSettled({ questions: undefined, step: 0, over: false })).toBe(true);
    });

    it('does, while none has arrived and the request is on', () => {
        expect(questionsSettled({ questions: [], step: 0, over: false })).toBe(false);
        expect(questionsSettled({ questions: [undefined, undefined], step: 1, over: false })).toBe(false);
    });

    it('does not, when the step has one', () => {
        expect(questionsSettled({ questions: [undefined, q], step: 1, over: false })).toBe(true);
    });

    it('does not, when a question of a later step arrived: they come in step order', () => {
        expect(questionsSettled({ questions: [undefined, undefined, q], step: 0, over: false })).toBe(true);
        expect(questionsSettled({ questions: [undefined, undefined, q], step: 1, over: false })).toBe(true);
    });

    it('does, when only an earlier step has one', () => {
        expect(questionsSettled({ questions: [q], step: 1, over: false })).toBe(false);
    });

    it('does not, when the questions are over (finished, failed, cut, never sent, or turned off)', () => {
        expect(questionsSettled({ questions: [], step: 0, over: true })).toBe(true);
    });
});
