import { describe, expect, it } from 'vitest';
import { SPEEDS, initialState, makeTimeline, moveTimes, position, reduce, settleMs, stepProgress, wordsOf, type Action, type PlayerState, type Timeline } from '../engine';
import type { Session } from '../types';

const sentence = (say: string, moves: Session['steps'][number]['sentences'][number]['moves'] = []) => ({ say, source: 'added' as const, at: '', moves });

const session: Session = {
    title: 'Test',
    steps: [
        { name: 'One', sentences: [sentence('a b c'), sentence('d e')] },
        { name: 'Two', sentences: [sentence('f g h i')] },
        { name: 'Three', sentences: [sentence('j'), sentence('k l'), sentence('m n o')] },
    ],
};
const tl: Timeline = makeTimeline(session);

const run = (actions: Action[], from: PlayerState = initialState()): PlayerState => actions.reduce((s, a) => reduce(tl, s, a), from);
const told = (g: number, shown: number) => run([{ type: 'start' }, { type: 'jump', step: tl.sentences[g].step }, ...Array.from({ length: g - tl.steps[tl.sentences[g].step].first }, () => ({ type: 'finish' }) as Action), { type: 'words', shown }]);

describe('the timeline', () => {
    it('flattens the sentences in order, with their step and their words', () => {
        expect(tl.sentences.map((s) => [s.g, s.step, s.index, s.words.length])).toEqual([
            [0, 0, 0, 3],
            [1, 0, 1, 2],
            [2, 1, 0, 4],
            [3, 2, 0, 1],
            [4, 2, 1, 2],
            [5, 2, 2, 3],
        ]);
        expect(tl.steps).toEqual([
            { first: 0, last: 1 },
            { first: 2, last: 2 },
            { first: 3, last: 5 },
        ]);
    });

    it('splits words on any white space, and ignores the space at the ends', () => {
        expect(wordsOf('  Một  ít\tở lại \n')).toEqual(['Một', 'ít', 'ở', 'lại']);
        expect(wordsOf('')).toEqual([]);
    });
});

describe('playback', () => {
    it('waits to be started: nothing is told, and the position is before the first sentence', () => {
        const s = initialState();
        expect(s.phase).toBe('ready');
        expect(position(tl, s)).toEqual({ g: -1, shown: 0, calm: false });
        expect(run([{ type: 'words', shown: 2 }, { type: 'finish' }])).toEqual(s);
    });

    it('tells a sentence word by word, then goes on to the next sentence of the step', () => {
        let s = run([{ type: 'start' }]);
        expect(position(tl, s)).toEqual({ g: 0, shown: 0, calm: false });
        s = run([{ type: 'words', shown: 2 }], s);
        expect(s.shown).toBe(2);
        s = run([{ type: 'words', shown: 3 }, { type: 'finish' }], s);
        expect(position(tl, s)).toEqual({ g: 1, shown: 0, calm: false });
    });

    it('never shows more words than the sentence has, and never takes a word back', () => {
        let s = run([{ type: 'start' }, { type: 'words', shown: 99 }]);
        expect(s.shown).toBe(3);
        s = run([{ type: 'words', shown: 1 }], s);
        expect(s.shown).toBe(3);
        s = run([{ type: 'words', shown: -4 }], run([{ type: 'start' }]));
        expect(s.shown).toBe(0);
    });

    it('stops at the end of a step and waits: a step never starts by itself', () => {
        const s = run([{ type: 'start' }, { type: 'finish' }, { type: 'finish' }]);
        expect(s.phase).toBe('ended');
        expect(position(tl, s)).toEqual({ g: 1, shown: 2, calm: true });
        // the clock cannot move it on
        expect(run([{ type: 'words', shown: 9 }, { type: 'finish' }], s)).toEqual(s);
    });

    it('goes on to the next step only when asked, and to the whole picture after the last step', () => {
        let s = run([{ type: 'start' }, { type: 'finish' }, { type: 'finish' }, { type: 'next' }]);
        expect(s.phase).toBe('telling');
        expect(position(tl, s)).toEqual({ g: 2, shown: 0, calm: false });
        s = run([{ type: 'finish' }, { type: 'next' }], s);
        expect(position(tl, s).g).toBe(3);
        s = run([{ type: 'next' }], s);
        expect(s.phase).toBe('whole');
        expect(position(tl, s)).toEqual({ g: 5, shown: 3, calm: true });
        expect(run([{ type: 'next' }], s)).toEqual(s);
    });

    it('pauses and resumes in the middle of a sentence, and a paused clock changes nothing', () => {
        let s = run([{ type: 'start' }, { type: 'words', shown: 1 }, { type: 'pause' }]);
        expect(s.paused).toBe(true);
        expect(run([{ type: 'words', shown: 3 }, { type: 'finish' }], s)).toEqual(s);
        s = run([{ type: 'resume' }, { type: 'words', shown: 2 }], s);
        expect(s.paused).toBe(false);
        expect(s.shown).toBe(2);
        expect(run([{ type: 'togglePause' }], s).paused).toBe(true);
        expect(run([{ type: 'togglePause' }, { type: 'togglePause' }], s).paused).toBe(false);
    });

    it('plays a step again from its first sentence', () => {
        const s = run([{ type: 'jump', step: 2 }, { type: 'finish' }, { type: 'finish' }, { type: 'again' }]);
        expect(position(tl, s)).toEqual({ g: 3, shown: 0, calm: false });
        const ended = run([{ type: 'jump', step: 0 }, { type: 'finish' }, { type: 'finish' }, { type: 'again' }]);
        expect(position(tl, ended)).toEqual({ g: 0, shown: 0, calm: false });
        expect(ended.phase).toBe('telling');
    });

    it('jumps to any step, from anywhere, and a jump leaves nothing of the place before it', () => {
        const a = run([{ type: 'start' }, { type: 'words', shown: 2 }, { type: 'pause' }, { type: 'jump', step: 2 }]);
        const b = run([{ type: 'jump', step: 2 }]);
        expect(a).toEqual(b);
        expect(a.paused).toBe(false);
        expect(run([{ type: 'jump', step: 9 }], b)).toEqual(b);
        expect(run([{ type: 'jump', step: -1 }], b)).toEqual(b);
        const fromWhole = run([{ type: 'whole' }, { type: 'jump', step: 1 }]);
        expect(position(tl, fromWhole)).toEqual({ g: 2, shown: 0, calm: false });
    });

    it('shows the whole picture, where tapping a step plays it again', () => {
        const s = run([{ type: 'whole' }]);
        expect(s.phase).toBe('whole');
        expect(position(tl, s).calm).toBe(true);
        expect(run([{ type: 'jump', step: 0 }], s).phase).toBe('telling');
    });

    it('changes the speed between 0.75 and 1.5, in steps, and keeps it across steps', () => {
        expect(SPEEDS).toEqual([0.75, 1, 1.25, 1.5]);
        expect(initialState().speed).toBe(1);
        expect(run([{ type: 'speed', speed: 0.2 }]).speed).toBe(0.75);
        expect(run([{ type: 'speed', speed: 9 }]).speed).toBe(1.5);
        expect(run([{ type: 'speed', speed: 1.2 }]).speed).toBe(1.25);
        const cycle = [1, 1.25, 1.5, 0.75, 1];
        let s = initialState();
        for (const expected of cycle.slice(1)) {
            s = reduce(tl, s, { type: 'faster' });
            expect(s.speed).toBe(expected);
        }
        expect(run([{ type: 'speed', speed: 1.5 }, { type: 'start' }, { type: 'finish' }, { type: 'finish' }, { type: 'next' }]).speed).toBe(1.5);
    });

    it('gives the same position for the same place, however it was reached', () => {
        const ways = [
            told(4, 1),
            run([{ type: 'jump', step: 2 }, { type: 'finish' }, { type: 'words', shown: 1 }]),
            run([{ type: 'whole' }, { type: 'jump', step: 2 }, { type: 'finish' }, { type: 'pause' }, { type: 'words', shown: 1 }, { type: 'resume' }]),
        ];
        // the last one was paused before the word came: it stays at word 0
        expect(position(tl, ways[0])).toEqual({ g: 4, shown: 1, calm: false });
        expect(position(tl, ways[1])).toEqual({ g: 4, shown: 1, calm: false });
        expect(position(tl, ways[2])).toEqual({ g: 4, shown: 0, calm: false });
    });
});

describe('the track', () => {
    it('fills the sentences told, the part of the one being told, and none after it', () => {
        const s = told(1, 1);
        expect(stepProgress(tl, s)).toEqual([[1, 0.5], [0], [0, 0, 0]]);
    });

    it('fills a step that has ended, and everything in the whole picture', () => {
        const ended = run([{ type: 'start' }, { type: 'finish' }, { type: 'finish' }]);
        expect(stepProgress(tl, ended)).toEqual([[1, 1], [0], [0, 0, 0]]);
        expect(stepProgress(tl, run([{ type: 'whole' }]))).toEqual([[1, 1], [1], [1, 1, 1]]);
    });

    it('is empty before the start', () => {
        expect(stepProgress(tl, initialState())).toEqual([[0, 0], [0], [0, 0, 0]]);
    });
});

describe('settling time', () => {
    it('gives every sentence time after its last word for the board to finish, and a picture more', () => {
        const plain = settleMs(sentence('a b c'));
        const picture = settleMs(
            sentence('a b c', [{ type: 'picture', of: 'x', words: ['x', 'y'], shows: 'x', kind: 'photo' }]),
        );
        expect(plain).toBeGreaterThan(300);
        expect(picture).toBeGreaterThan(plain);
        expect(settleMs(sentence('a b c', [{ type: 'send', from: 'a', to: 'b', what: 'x' }]))).toBeGreaterThan(plain);
    });
});

describe('when the moves of a sentence play', () => {
    const place = (id: string) => ({ type: 'place' as const, id, shape: 'box', name: id });
    const picture = { type: 'picture' as const, of: 'x', words: ['a', 'b'], shows: 'x', kind: 'photo' as const };

    it('starts the first move at once and spreads the others over the words', () => {
        expect(moveTimes(8, [])).toEqual([]);
        expect(moveTimes(8, [place('a')])).toEqual([{ start: 0 }]);
        expect(moveTimes(8, [place('a'), place('b'), place('c'), place('d')])).toEqual([{ start: 0 }, { start: 2 }, { start: 4 }, { start: 6 }]);
        expect(moveTimes(2, [place('a'), place('b'), place('c')])).toEqual([{ start: 0 }, { start: 1 }, { start: 2 }]);
    });

    it('lets a picture open large for the first half of the sentence, and starts what follows when it has landed', () => {
        const times = moveTimes(10, [picture, place('a'), place('b')]);
        expect(times[0]).toEqual({ start: 0, land: 6 });
        expect(times[1].start).toBe(6);
        expect(times[2].start).toBeGreaterThan(6);
        expect(times[2].start).toBeLessThanOrEqual(10);
    });

    it('fits what comes before a picture into the first third', () => {
        const times = moveTimes(10, [place('a'), place('b'), picture]);
        expect(times.map((t) => t.start)).toEqual([0, 2, 3]);
        expect(times[2].land).toBe(6);
    });

    it('never starts a move after the last word, and always lands a picture on a word that is told', () => {
        for (const words of [1, 2, 3, 5, 11]) {
            for (const moves of [[picture], [picture, place('a')], [place('a'), picture, place('b')]]) {
                for (const t of moveTimes(words, moves)) {
                    expect(t.start).toBeLessThanOrEqual(words);
                    if (t.land !== undefined) {
                        expect(t.land).toBeGreaterThan(t.start === words ? -1 : t.start - 1);
                        expect(t.land).toBeLessThanOrEqual(words);
                    }
                }
            }
        }
    });
});

describe('a session that is still arriving', () => {
    const first = (n: number, more: boolean): Timeline => makeTimeline({ title: session.title, steps: session.steps.slice(0, n) }, more);
    const play = (timeline: Timeline, actions: Action[], from: PlayerState = initialState()): PlayerState => actions.reduce((s, a) => reduce(timeline, s, a), from);

    it('says whether more steps are coming, and a session that is whole says no', () => {
        expect(makeTimeline(session).more).toBe(false);
        expect(first(2, true).more).toBe(true);
    });

    it('keeps a place valid when steps arrive after it: the same state gives the same position with more steps', () => {
        const state = play(first(1, true), [{ type: 'start' }, { type: 'words', shown: 2 }]);
        expect(position(first(2, true), state)).toEqual(position(first(1, true), state));
        expect(stepProgress(first(2, true), state)[0]).toEqual(stepProgress(first(1, true), state)[0]);
    });

    it('does not tell a sentence again, or go on by itself, when a step arrives while the learner reads', () => {
        const short = first(1, true);
        const ended = play(short, [{ type: 'start' }, { type: 'finish' }, { type: 'finish' }]);
        expect(ended.phase).toBe('ended');
        const grown = first(2, true);
        expect(reduce(grown, ended, { type: 'arrived' })).toEqual(ended);
        const telling = play(short, [{ type: 'start' }, { type: 'words', shown: 2 }]);
        expect(reduce(grown, telling, { type: 'arrived' })).toEqual(telling);
    });

    it('waits when the learner asks for the next step at the end of the last one there is, and says so', () => {
        const short = first(1, true);
        const ended = play(short, [{ type: 'start' }, { type: 'finish' }, { type: 'finish' }]);
        const asked = reduce(short, ended, { type: 'next' });
        expect(asked).toMatchObject({ phase: 'ended', g: 1, waiting: true });
        expect(ended.waiting).toBe(false);
    });

    it('goes on to the step that arrives, but only for a learner who asked for it', () => {
        const short = first(1, true);
        const asked = play(short, [{ type: 'start' }, { type: 'finish' }, { type: 'finish' }, { type: 'next' }]);
        const next = reduce(first(2, true), asked, { type: 'arrived' });
        expect(next).toMatchObject({ phase: 'telling', g: 2, shown: 0, waiting: false });
    });

    it('treats the next step asked for in the middle of the last one there is as asked for at its end', () => {
        const short = first(1, true);
        const asked = play(short, [{ type: 'start' }, { type: 'words', shown: 1 }, { type: 'next' }]);
        expect(asked).toMatchObject({ phase: 'ended', g: 1, shown: 2, waiting: true });
    });

    it('goes to the whole picture when the learner waited and no more steps come', () => {
        const short = first(1, true);
        const asked = play(short, [{ type: 'start' }, { type: 'finish' }, { type: 'finish' }, { type: 'next' }]);
        expect(reduce(first(1, false), asked, { type: 'arrived' })).toMatchObject({ phase: 'whole', waiting: false });
        // and keeps waiting while more may still come
        expect(reduce(first(1, true), asked, { type: 'arrived' })).toEqual(asked);
    });

    it('shows no whole picture while more steps may come, but one when the session is cut short', () => {
        const short = first(1, true);
        const ended = play(short, [{ type: 'start' }, { type: 'finish' }, { type: 'finish' }]);
        expect(reduce(short, ended, { type: 'whole' })).toEqual(ended);
        const cut = first(1, false);
        expect(reduce(cut, ended, { type: 'next' }).phase).toBe('whole');
        expect(reduce(cut, ended, { type: 'whole' }).phase).toBe('whole');
    });

    it('stops waiting when the learner does anything else', () => {
        const short = first(1, true);
        const asked = play(short, [{ type: 'start' }, { type: 'finish' }, { type: 'finish' }, { type: 'next' }]);
        for (const action of [{ type: 'again' }, { type: 'jump', step: 0 }, { type: 'togglePause' }] as Action[]) expect(reduce(short, asked, action).waiting, action.type).toBe(false);
    });
});
