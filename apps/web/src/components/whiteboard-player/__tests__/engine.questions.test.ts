import { describe, expect, it } from 'vitest';
import { askView } from '../askView';
import { beatText, beatWords, canTap, hearAgain, initialState, makeTimeline, position, reduce, stepProgress, type Action, type PlayerState, type Timeline } from '../engine';
import type { Question } from '../questions';
import type { Session } from '../types';

/**
 * The rules of the question after a step, in the pure engine: when a step asks, what a tap does, how a miss and the help go,
 * what "Show the answer" and Next do, what a late question does, and what is remembered for the end. No React, no clock.
 */

const place = (id: string, name: string) => ({ type: 'place' as const, id, shape: 'box', icon: '', name });
const sentence = (say: string, moves: Session['steps'][number]['sentences'][number]['moves'] = []) => ({ say, source: 'added' as const, at: '', moves });

const session: Session = {
    title: 'Test',
    steps: [
        { name: 'One', sentences: [sentence('a b c', [place('a', 'Alpha')]), sentence('d e', [place('b', 'Beta'), place('c', 'Gamma')])] },
        { name: 'Two', sentences: [sentence('f g h i', [place('d', 'Delta')])] },
        { name: 'Three', sentences: [sentence('j k')] },
    ],
};

const parts = (...ids: string[]) => ids.map((id) => ({ id, name: id }));
const q1: Question = { ask: 'Which one now', answer: 'b', why: 'Because beta is so', help: { step: 1, sentence: 1 }, parts: parts('a', 'b', 'c') };
const q2: Question = { ask: 'Which of four', answer: 'd', why: 'Delta it is', help: { step: 1, sentence: 2 }, parts: parts('a', 'b', 'c', 'd') };

const asking = makeTimeline(session, false, [q1, q2, undefined]);
const plain = makeTimeline(session, false);
const run = (tl: Timeline, actions: Action[], from: PlayerState = initialState()): PlayerState => actions.reduce((s, a) => reduce(tl, s, a), from);

/** Step 1 told to its last word: the question is being told. */
const finishStep = (tl = asking, from: PlayerState = run(tl, [{ type: 'start' }])) => run(tl, [{ type: 'finish' }, { type: 'finish' }], from);
/** Step 1 told and its question told: it waits for a tap. */
const open = (tl = asking): PlayerState => run(tl, [{ type: 'words', shown: 99 }, { type: 'finish' }], finishStep(tl));

describe('a step that has a question', () => {
    it('ends with it: the sentences are told, then the question is told, in the place of the sentences', () => {
        const s = finishStep();
        expect([s.phase, s.beat, s.g, s.shown]).toEqual(['telling', 'ask', 1, 0]);
        expect(beatText(asking, s)).toBe('Which one now');
        expect(beatWords(asking, s)).toEqual(['Which', 'one', 'now']);
    });

    it('counts the words of the question, and never more', () => {
        const s = run(asking, [{ type: 'words', shown: 2 }], finishStep());
        expect(s.shown).toBe(2);
        expect(run(asking, [{ type: 'words', shown: 40 }], s).shown).toBe(3);
    });

    it('waits for the learner once the question is told: the tutor is calm, nothing moves on by itself', () => {
        const s = open();
        expect([s.phase, s.beat]).toEqual(['ended', 'ask']);
        expect(canTap(asking, s)).toBe(true);
        expect(position(asking, s).calm).toBe(true);
        expect(run(asking, [{ type: 'finish' }, { type: 'words', shown: 1 }], s)).toEqual(s);
    });

    it('lets a learner who is quicker than the voice tap while the question is still being told', () => {
        const told = finishStep();
        expect(canTap(asking, told)).toBe(true);
        expect(run(asking, [{ type: 'tap', id: 'b' }], told).beat).toBe('why');
    });

    it('is calm on the board while it is told: the position is a step end, and the step track is full', () => {
        const s = finishStep();
        // the last sentence of the step, as the step left it
        expect(position(asking, s)).toEqual({ g: 1, shown: 2, calm: true });
        expect(stepProgress(asking, s)[0]).toEqual([1, 1]);
    });

    it('is not asked while the sentences of the step are told', () => {
        const s = run(asking, [{ type: 'start' }]);
        expect(canTap(asking, s)).toBe(false);
        expect(run(asking, [{ type: 'tap', id: 'b' }], s)).toEqual(s);
    });
});

describe('a step that has none', () => {
    it('ends as it always did: the step ends and the tutor waits', () => {
        const s = run(plain, [{ type: 'start' }, { type: 'finish' }, { type: 'finish' }]);
        expect([s.phase, s.beat]).toEqual(['ended', 'sentence']);
        expect(canTap(plain, s)).toBe(false);
        expect(run(plain, [{ type: 'tap', id: 'b' }, { type: 'showAnswer' }], s)).toEqual(s);
    });

    it('is the third step here: it has no question while the others have', () => {
        const s = run(asking, [{ type: 'jump', step: 2 }, { type: 'finish' }]);
        expect([s.phase, s.beat]).toEqual(['ended', 'sentence']);
    });
});

describe('a right tap', () => {
    it('tells the reason, then waits again with the step marked as answered at once', () => {
        const s = run(asking, [{ type: 'tap', id: 'b' }], open());
        expect([s.phase, s.beat, s.result, s.picked]).toEqual(['telling', 'why', 'right', 'b']);
        expect(beatText(asking, s)).toBe('Because beta is so');
        const done = run(asking, [{ type: 'finish' }], s);
        expect([done.phase, done.beat]).toEqual(['ended', 'why']);
        expect(done.results).toEqual({ 0: 'first' });
        expect(canTap(asking, done)).toBe(false);
        expect(beatText(asking, done)).toBe('Because beta is so');
    });

    it('is marked right on the second try as needing more than one', () => {
        const s = run(asking, [{ type: 'tap', id: 'a' }, { type: 'finish' }, { type: 'tap', id: 'b' }], open());
        expect(s.result).toBe('right');
        expect(s.results).toEqual({ 0: 'more' });
    });

    it('does nothing when a part that is not one of the parts is tapped', () => {
        const s = open();
        expect(run(asking, [{ type: 'tap', id: 'zz' }], s)).toEqual(s);
        expect(run(asking, [{ type: 'tap', id: 'd' }], s)).toEqual(s);
    });
});

describe('a wrong tap', () => {
    it('marks the part, and tells again the sentence that helps: the words and the place of that sentence', () => {
        const s = run(asking, [{ type: 'tap', id: 'a' }], open());
        expect([s.phase, s.beat, s.miss, s.tries]).toEqual(['telling', 'help', 'a', 1]);
        expect(beatText(asking, s)).toBe('a b c');
        expect(s.results).toEqual({});
    });

    it('tells the help sentence of an earlier step when that is the one', () => {
        const tl = makeTimeline(session, false, [undefined, { ...q2, help: { step: 1, sentence: 2 } }, undefined]);
        const s = run(tl, [{ type: 'jump', step: 1 }, { type: 'finish' }, { type: 'finish' }, { type: 'tap', id: 'a' }]);
        expect(beatText(tl, s)).toBe('d e');
    });

    it('gives one more try: the question is asked again, the mark is gone, the part can be tapped again', () => {
        const s = run(asking, [{ type: 'tap', id: 'a' }, { type: 'finish' }], open());
        expect([s.phase, s.beat, s.miss, s.tries]).toEqual(['ended', 'ask', undefined, 1]);
        expect(canTap(asking, s)).toBe(true);
        expect(beatText(asking, s)).toBe('Which one now');
    });

    it('shows the answer with the reason after a second miss, and marks the step as needing more than one try', () => {
        const s = run(asking, [{ type: 'tap', id: 'a' }, { type: 'finish' }, { type: 'tap', id: 'c' }], open());
        expect([s.phase, s.beat, s.result, s.picked]).toEqual(['telling', 'why', 'shown', 'c']);
        expect(s.results).toEqual({ 0: 'more' });
        expect(canTap(asking, run(asking, [{ type: 'finish' }], s))).toBe(false);
    });

    it('takes no tap while the help is told', () => {
        const s = run(asking, [{ type: 'tap', id: 'a' }], open());
        expect(canTap(asking, s)).toBe(false);
        expect(run(asking, [{ type: 'tap', id: 'b' }], s)).toEqual(s);
    });
});

describe('"Show the answer"', () => {
    it('works whenever it is offered: while the help is told, and while the question or the help is paused', () => {
        const help = run(asking, [{ type: 'tap', id: 'a' }], open());
        for (const from of [help, run(asking, [{ type: 'pause' }], help), run(asking, [{ type: 'pause' }], finishStep())]) {
            expect(askView(asking, from).canShow).toBe(true);
            const s = run(asking, [{ type: 'showAnswer' }], from);
            expect([s.phase, s.paused, s.beat, s.result, s.miss]).toEqual(['telling', false, 'why', 'shown', undefined]);
            expect(s.results).toEqual({ 0: 'more' });
        }
    });

    it('is not the only thing that works while the question is paused: the parts can be tapped, and the telling goes on', () => {
        const paused = run(asking, [{ type: 'pause' }], finishStep());
        expect(canTap(asking, paused)).toBe(true);
        const s = run(asking, [{ type: 'tap', id: 'b' }], paused);
        expect([s.beat, s.paused, s.result]).toEqual(['why', false, 'right']);
    });

    it('tells the reason and marks the step as needing more than one try', () => {
        const s = run(asking, [{ type: 'showAnswer' }], open());
        expect([s.phase, s.beat, s.result, s.picked]).toEqual(['telling', 'why', 'shown', undefined]);
        expect(s.results).toEqual({ 0: 'more' });
    });

    it('is there while the question is told too, and not once it has been answered', () => {
        expect(run(asking, [{ type: 'showAnswer' }], finishStep()).beat).toBe('why');
        const answered = run(asking, [{ type: 'showAnswer' }, { type: 'finish' }], open());
        expect(run(asking, [{ type: 'showAnswer' }], answered)).toEqual(answered);
    });
});

describe('Next, Show me again and jumping', () => {
    it('Next skips the question at any point and leaves no mark', () => {
        for (const state of [finishStep(), open(), run(asking, [{ type: 'tap', id: 'a' }], open())]) {
            const s = run(asking, [{ type: 'next' }], state);
            expect([s.phase, s.g, s.beat, s.results]).toEqual(['telling', 2, 'sentence', {}]);
        }
    });

    it('Next after an answer goes on, and keeps the mark', () => {
        const s = run(asking, [{ type: 'tap', id: 'b' }, { type: 'finish' }, { type: 'next' }], open());
        expect([s.g, s.beat, s.results]).toEqual([2, 'sentence', { 0: 'first' }]);
    });

    it('Show me again tells the step from its first sentence, and asks afresh at its end', () => {
        const answered = run(asking, [{ type: 'tap', id: 'a' }, { type: 'finish' }], open());
        const again = run(asking, [{ type: 'again' }], answered);
        expect([again.phase, again.g, again.beat, again.tries, again.miss]).toEqual(['telling', 0, 'sentence', 0, undefined]);
        const asked = finishStep(asking, again);
        expect([asked.beat, asked.tries]).toEqual(['ask', 0]);
    });

    it('jumping to a step with a question asks it at the end of that step', () => {
        const s = run(asking, [{ type: 'jump', step: 1 }, { type: 'finish' }]);
        expect([s.phase, s.beat, s.g]).toEqual(['telling', 'ask', 2]);
    });

    it('pausing holds the question as it is, for any beat, and resuming goes on', () => {
        for (const state of [finishStep(), run(asking, [{ type: 'tap', id: 'a' }], open()), run(asking, [{ type: 'tap', id: 'b' }], open())]) {
            const paused = run(asking, [{ type: 'pause' }, { type: 'words', shown: 2 }, { type: 'finish' }], state);
            expect([paused.paused, paused.beat, paused.phase, paused.shown]).toEqual([true, state.beat, 'telling', state.shown]);
            expect(run(asking, [{ type: 'resume' }], paused).paused).toBe(false);
        }
    });

    it('the last step asking its question, and Next after it, goes to the whole picture', () => {
        const tl = makeTimeline(session, false, [undefined, undefined, { ...q1, help: { step: 1, sentence: 1 } }]);
        const s = run(tl, [{ type: 'jump', step: 2 }, { type: 'finish' }]);
        expect(s.beat).toBe('ask');
        expect(run(tl, [{ type: 'next' }], s).phase).toBe('whole');
    });
});

describe('a question that arrives after its step has ended', () => {
    const late = run(plain, [{ type: 'start' }, { type: 'finish' }, { type: 'finish' }]);

    it('appears at once where the learner is, with the tutor calm, and the phase does not change', () => {
        const s = reduce(asking, late, { type: 'sync' });
        expect([s.phase, s.beat, s.g, s.tries]).toEqual(['ended', 'ask', 1, 0]);
        expect(canTap(asking, s)).toBe(true);
    });

    it('is not told by the voice: no sentence is started', () => {
        const s = reduce(asking, late, { type: 'sync' });
        expect(s.phase).toBe('ended');
        expect(s.g).toBe(late.g);
        expect(s.paused).toBe(false);
    });

    it('is not shown to a learner who has moved on', () => {
        const moved = run(plain, [{ type: 'next' }], late);
        expect(reduce(asking, moved, { type: 'sync' })).toEqual(moved);
    });

    it('is shown when the step is heard again', () => {
        const moved = run(asking, [{ type: 'sync' }, { type: 'jump', step: 2 }, { type: 'jump', step: 0 }, { type: 'finish' }, { type: 'finish' }], run(plain, [{ type: 'next' }], late));
        expect(moved.beat).toBe('ask');
    });

    it('waits for a sentence that is being told, and asks when the step ends', () => {
        const telling = run(plain, [{ type: 'start' }]);
        expect(reduce(asking, telling, { type: 'sync' })).toEqual(telling);
        expect(finishStep(asking, telling).beat).toBe('ask');
    });

    it('does not break in on the end of the last step that is still waiting for the next one', () => {
        const growing = makeTimeline(session, true, [q1]);
        const waiting = run(growing, [{ type: 'jump', step: 2 }, { type: 'finish' }, { type: 'next' }]);
        expect(waiting.waiting).toBe(true);
        expect(reduce(growing, waiting, { type: 'sync' })).toEqual(waiting);
    });
});

describe('when questions are turned off', () => {
    it('takes away an open question and leaves the step ended as it is without one', () => {
        const s = reduce(plain, open(), { type: 'sync' });
        expect([s.phase, s.beat]).toEqual(['ended', 'sentence']);
    });

    it('takes away a question that is being told, and the step ends where it is', () => {
        const s = reduce(plain, finishStep(), { type: 'sync' });
        expect([s.phase, s.beat]).toEqual(['ended', 'sentence']);
        expect(s.shown).toBe(asking.sentences[1].words.length);
    });

    it('keeps what was learned for the end', () => {
        const answered = run(asking, [{ type: 'tap', id: 'a' }, { type: 'finish' }, { type: 'tap', id: 'c' }, { type: 'finish' }], open());
        expect(reduce(plain, answered, { type: 'sync' }).results).toEqual({ 0: 'more' });
    });
});

describe('the end', () => {
    it('offers for hearing again the steps that took more than one try, in step order, and none that were skipped or right at once', () => {
        const tl = asking;
        let s = open(tl);
        s = run(tl, [{ type: 'tap', id: 'b' }, { type: 'finish' }, { type: 'next' }, { type: 'words', shown: 9 }, { type: 'finish' }, { type: 'tap', id: 'a' }, { type: 'finish' }, { type: 'tap', id: 'b' }, { type: 'finish' }], s);
        expect(s.results).toEqual({ 0: 'first', 1: 'more' });
        expect(hearAgain(s)).toEqual([1]);
        expect(hearAgain(run(tl, [{ type: 'next' }, { type: 'next' }], s))).toEqual([1]);
    });

    it('leaves no mark for a skipped question', () => {
        const s = run(asking, [{ type: 'next' }, { type: 'next' }, { type: 'next' }], open());
        expect(s.phase).toBe('whole');
        expect(hearAgain(s)).toEqual([]);
        expect(s.results).toEqual({});
    });

    it('a step heard again and answered right at once is no longer offered', () => {
        const s = run(asking, [{ type: 'tap', id: 'a' }, { type: 'finish' }, { type: 'showAnswer' }, { type: 'finish' }], open());
        expect(hearAgain(s)).toEqual([0]);
        const again = run(asking, [{ type: 'again' }, { type: 'finish' }, { type: 'finish' }, { type: 'words', shown: 9 }, { type: 'finish' }, { type: 'tap', id: 'b' }], s);
        expect(hearAgain(again)).toEqual([]);
    });
});
