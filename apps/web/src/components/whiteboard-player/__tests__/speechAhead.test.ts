import { describe, expect, it } from 'vitest';
import { beatText, initialState, makeTimeline, reduce, type Action, type PlayerState, type Timeline } from '../engine';
import type { Question } from '../questions';
import { speechAhead } from '../speechAhead';
import type { Session } from '../types';

/**
 * What the reading voice makes at each moment: the text told now, and what may be told next. The texts must be the very strings
 * the player gives the word source, or the cache of the voice misses them.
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
const plain = makeTimeline(session);
const run = (tl: Timeline, actions: Action[], from: PlayerState = initialState()): PlayerState => actions.reduce((s, a) => reduce(tl, s, a), from);
const started = (tl: Timeline) => run(tl, [{ type: 'start' }]);
/** Step 1 told to its last sentence; its question is being told. */
const askTold = () => run(asking, [{ type: 'finish' }, { type: 'finish' }], started(asking));
/** ...and told to its end: it waits for a tap. */
const askWaits = () => run(asking, [{ type: 'finish' }], askTold());

describe('what is made ahead, as it was, without questions', () => {
    it('before the start: the first sentence, and nothing after it', () => {
        expect(speechAhead(plain, initialState())).toEqual({ now: 'a b c', next: [] });
    });

    it('telling a sentence: it, and the following one', () => {
        expect(speechAhead(plain, started(plain))).toEqual({ now: 'a b c', next: ['d e'] });
    });

    it('the last sentence of a step: it, and the first sentence of the next step', () => {
        const last = run(plain, [{ type: 'finish' }], started(plain));
        expect(speechAhead(plain, last)).toEqual({ now: 'd e', next: ['f g h i'] });
    });

    it('a step that has ended: nothing now, the first sentence of the next step ahead', () => {
        const ended = run(plain, [{ type: 'finish' }, { type: 'finish' }], started(plain));
        expect(ended.phase).toBe('ended');
        expect(speechAhead(plain, ended)).toEqual({ now: undefined, next: ['f g h i'] });
    });

    it('the last sentence there is, and the whole picture: nothing ahead', () => {
        const lastStep = run(plain, [{ type: 'jump', step: 2 }]);
        expect(speechAhead(plain, lastStep)).toEqual({ now: 'j k', next: [] });
        expect(speechAhead(plain, run(plain, [{ type: 'whole' }]))).toEqual({ now: undefined, next: [] });
    });

    it('a step that has a question is the same when the learner turned the questions off (a timeline with none)', () => {
        // the reference: what the player asked of the voice before there were questions
        const before = (tl: Timeline, s: PlayerState) => {
            const next = tl.sentences[s.g + 1]?.sentence.say;
            if (s.phase === 'whole') return { now: undefined, next: [] };
            if (s.phase === 'ready') return { now: tl.sentences[0]?.sentence.say, next: [] };
            if (s.phase === 'ended') return { now: undefined, next: next ? [next] : [] };
            return { now: tl.sentences[s.g].sentence.say, next: next ? [next] : [] };
        };
        let s = started(plain);
        const seen: PlayerState[] = [initialState(), s];
        for (const action of [{ type: 'finish' }, { type: 'finish' }, { type: 'next' }, { type: 'finish' }, { type: 'pause' }, { type: 'resume' }, { type: 'next' }, { type: 'finish' }, { type: 'next' }] as Action[]) {
            s = reduce(plain, s, action);
            seen.push(s);
        }
        for (const state of seen) expect(speechAhead(plain, state), `${state.phase} g${state.g}`).toEqual(before(plain, state));
    });
});

describe('what is made ahead for a step that has a question', () => {
    it('the last sentence of the step: the question comes next, not the first sentence of the next step', () => {
        const last = run(asking, [{ type: 'finish' }], started(asking));
        expect(speechAhead(asking, last)).toEqual({ now: 'd e', next: ['Which one now'] });
    });

    it('a sentence that is not the last one of the step: the following sentence, as before', () => {
        expect(speechAhead(asking, started(asking))).toEqual({ now: 'a b c', next: ['d e'] });
    });

    it('the question told: it, and then the reason, and then the sentence for the likely miss', () => {
        expect(speechAhead(asking, askTold())).toEqual({ now: 'Which one now', next: ['Because beta is so', 'a b c'] });
    });

    it('the question told, and the learner paused: the same', () => {
        expect(speechAhead(asking, run(asking, [{ type: 'pause' }], askTold()))).toEqual({ now: 'Which one now', next: ['Because beta is so', 'a b c'] });
    });

    it('the question waiting for a tap: nothing now, the reason and then the help ahead', () => {
        const waits = askWaits();
        expect([waits.phase, waits.beat]).toEqual(['ended', 'ask']);
        expect(speechAhead(asking, waits)).toEqual({ now: undefined, next: ['Because beta is so', 'a b c'] });
    });

    it('a wrong tap: the help sentence is told now, and then the reason (the question is not told again)', () => {
        const missed = run(asking, [{ type: 'tap', id: 'a' }], askWaits());
        expect(missed.beat).toBe('help');
        expect(speechAhead(asking, missed)).toEqual({ now: 'a b c', next: ['Because beta is so'] });
        const again = run(asking, [{ type: 'finish' }], missed);
        expect([again.phase, again.beat, again.tries]).toEqual(['ended', 'ask', 1]);
        // the one more try: the reason is the only thing that may be needed
        expect(speechAhead(asking, again)).toEqual({ now: undefined, next: ['Because beta is so'] });
    });

    it('a right tap, or the answer shown: the reason is told now, and the next step ahead', () => {
        const right = run(asking, [{ type: 'tap', id: 'b' }], askWaits());
        expect(speechAhead(asking, right)).toEqual({ now: 'Because beta is so', next: ['f g h i'] });
        const shown = run(asking, [{ type: 'showAnswer' }], askTold());
        expect(speechAhead(asking, shown)).toEqual({ now: 'Because beta is so', next: ['f g h i'] });
    });

    it('the reason told, the step over: nothing now, the next step ahead; at the last step nothing', () => {
        const ended = run(asking, [{ type: 'tap', id: 'b' }, { type: 'finish' }], askWaits());
        expect(ended.phase).toBe('ended');
        expect(speechAhead(asking, ended)).toEqual({ now: undefined, next: ['f g h i'] });
        const twoAsked = run(asking, [{ type: 'jump', step: 1 }, { type: 'finish' }, { type: 'finish' }, { type: 'showAnswer' }]);
        expect(speechAhead(asking, twoAsked)).toEqual({ now: 'Delta it is', next: ['j k'] });
        const lastStep = makeTimeline(session, false, [undefined, undefined, q1]);
        const lastReason = run(lastStep, [{ type: 'jump', step: 2 }, { type: 'finish' }, { type: 'showAnswer' }]);
        expect(speechAhead(lastStep, lastReason)).toEqual({ now: 'Because beta is so', next: [] });
    });

    it('the help that is not in the timeline falls back to the reason, as the player tells it, and is not made twice', () => {
        const odd = makeTimeline(session, false, [{ ...q1, help: { step: 1, sentence: 9 } }, undefined, undefined]);
        const told = run(odd, [{ type: 'finish' }, { type: 'finish' }], started(odd));
        expect(speechAhead(odd, told).next).toEqual(['Because beta is so']);
    });

    it('a question that arrives while the step has ended: the question is ahead, and nothing now', () => {
        const ended = run(plain, [{ type: 'finish' }, { type: 'finish' }], started(plain));
        const late = makeTimeline(session, false, [q1, undefined, undefined]);
        // before the question opens (it is opened by `sync`), the step is as it was: the next step ahead
        const sentenceBeat = speechAhead(late, ended);
        expect(sentenceBeat.now).toBeUndefined();
        expect(sentenceBeat.next).toEqual(['Which one now']);
        const opened = reduce(late, ended, { type: 'sync' });
        expect(speechAhead(late, opened)).toEqual({ now: undefined, next: ['Because beta is so', 'a b c'] });
    });
});

describe('the texts are the strings the player gives the word source', () => {
    it('now is the sentence or the beat text, at every state of a walk through a session with questions', () => {
        const actions: Action[] = [
            { type: 'finish' }, { type: 'finish' }, { type: 'tap', id: 'a' }, { type: 'finish' }, { type: 'tap', id: 'c' }, { type: 'finish' }, { type: 'next' },
            { type: 'finish' }, { type: 'pause' }, { type: 'resume' }, { type: 'finish' }, { type: 'showAnswer' }, { type: 'finish' }, { type: 'next' }, { type: 'finish' }, { type: 'whole' },
        ];
        let s = started(asking);
        const states: PlayerState[] = [s];
        for (const action of actions) {
            s = reduce(asking, s, action);
            states.push(s);
        }
        for (const state of states) {
            const now = speechAhead(asking, state).now;
            if (state.phase === 'telling') {
                const told = state.beat === 'sentence' ? asking.sentences[state.g].sentence.say : beatText(asking, state);
                expect(now, `${state.phase} ${state.beat} g${state.g}`).toBe(told);
            } else expect(now, `${state.phase} ${state.beat}`).toBeUndefined();
        }
    });

    it('what comes next is what the engine then tells: after each finish, the next text told is the first of those made ahead', () => {
        const checks: Array<[PlayerState, Action[]]> = [
            [run(asking, [{ type: 'finish' }], started(asking)), [{ type: 'finish' }]], // last sentence -> the question
            [askTold(), [{ type: 'showAnswer' }]], // question -> the reason
            [askWaits(), [{ type: 'tap', id: 'a' }]], // waiting -> the help
            [run(asking, [{ type: 'tap', id: 'a' }], askWaits()), [{ type: 'finish' }]], // help told -> waits (the reason may follow)
            [run(asking, [{ type: 'tap', id: 'b' }], askWaits()), [{ type: 'next' }]], // the reason, skipped -> the next step
        ];
        for (const [from, then] of checks) {
            const ahead = speechAhead(asking, from);
            const after = run(asking, then, from);
            const told = after.phase === 'telling' ? (after.beat === 'sentence' ? asking.sentences[after.g].sentence.say : beatText(asking, after)) : undefined;
            if (told !== undefined) expect(ahead.next, `${from.beat} -> ${after.beat}`).toContain(told);
        }
    });
});
