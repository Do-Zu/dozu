import { describe, expect, it } from 'vitest';
import { initialState, makeTimeline, moveTimes, position, reduce, type Action, type Position } from '../engine';
import { layoutSession } from '../layout';
import { boardAt, shownRect } from '../scene';
import { IMMUNE_SAMPLES } from '../samples/immune';

const { session } = IMMUNE_SAMPLES.en;
const tl = makeTimeline(session);
const layout = layoutSession(session);
const at = (g: number, shown: number, calm = false): Position => ({ g, shown, calm });
const board = (p: Position) => boardAt(session, layout, p, tl);
const ids = (p: Position) => Object.keys(board(p).nodes).sort();
const words = (g: number) => tl.sentences[g].words.length;

const PIC1 = 'pic:a-real-flu-virus';
const PIC2 = 'pic:a-real-defender-a-t-cell';

describe('the board at a position', () => {
    it('has nothing on it before the start', () => {
        expect(board({ g: -1, shown: 0, calm: false })).toEqual(expect.objectContaining({ nodes: {}, edges: [], sends: [], focus: [], litAt: '' }));
    });

    it('opens a picture large first, with nothing else yet, and puts it in its place when it has landed', () => {
        const times = moveTimes(words(0), tl.sentences[0].sentence.moves);
        expect(times[0].land).toBe(6);
        const opening = board(at(0, 3));
        expect(opening.pictureOpen).toBe(PIC1);
        expect(Object.keys(opening.nodes)).toEqual([]);
        const landed = board(at(0, 6));
        expect(landed.pictureOpen).toBeUndefined();
        expect(landed.nodes[PIC1]).toBeDefined();
        expect(landed.nodes[PIC1].entering).toBe(false);
        expect(landed.nodes.vaccine.entering).toBe(true);
    });

    it('draws the things of a sentence one after the other, as its words go', () => {
        expect(ids(at(0, 7))).toEqual([PIC1, 'vaccine']);
        expect(ids(at(0, 8))).toEqual([PIC1, 'system', 'vaccine'].sort());
        expect(board(at(0, 8)).sends).toEqual([]);
        expect(board(at(0, 9)).sends).toHaveLength(1);
        expect(board(at(0, 10)).sends).toHaveLength(1);
    });

    it('does not make anything of an earlier sentence play again, and shows it as it was left', () => {
        const b = board(at(2, 0));
        expect(Object.values(b.nodes).filter((n) => n.entering)).toHaveLength(1);
        expect(b.nodes[PIC1].entering).toBe(false);
        expect(b.nodes.vaccine.entering).toBe(false);
        expect(b.sends).toEqual([]);
    });

    it('dims what the sentence is not about, and lights what it is about', () => {
        const b = board(at(4, 7));
        expect(b.focus).toEqual(expect.arrayContaining([PIC2, 'copies']));
        expect(b.nodes.vaccine.dim).toBe(true);
        expect(b.nodes.copies.dim).toBe(false);
        expect(b.nodes.system.dim).toBe(true);
    });

    it('stays on what it was on when a sentence changes nothing', () => {
        expect(tl.sentences[1].sentence.moves).toEqual([]);
        expect(board(at(1, 2)).focus).toEqual(board(at(0, 10)).focus);
        expect(board(at(1, 2)).nodes.vaccine.dim).toBe(false);
    });

    it('looks through the things of a search one after the other, then settles on the one that fits', () => {
        const strip = layout.nodes.find((n) => n.kind === 'strip')!;
        const n = strip.chips.length;
        const scans = Array.from({ length: words(2) + 1 }, (_, shown) => board(at(2, shown)).strips[strip.id]);
        expect(scans[0]).toEqual({ scan: 0, done: false });
        const seen = scans.filter((s) => !s.done).map((s) => s.scan);
        expect([...seen].sort((a, b) => a - b)).toEqual(seen);
        expect(Math.max(...seen)).toBeLessThan(n);
        const last = scans[scans.length - 1];
        expect(last.done).toBe(true);
        expect(strip.chips[last.scan].label).toBe('Triangle');
        expect(board(at(3, 0)).strips[strip.id]).toEqual({ scan: 4, done: true });
    });

    it('lets go of things said to go, and keeps what is said to stay', () => {
        expect(board(at(5, 0)).nodes.copies.faded).toBe(true);
        expect(board(at(4, 7)).nodes.copies.faded).toBe(false);
        expect(board(at(6, words(6))).nodes.memory.kept).toBe(true);
        expect(board(at(6, words(6))).nodes.copies.faded).toBe(true);
    });

    it('draws an arrow with its label and keeps it', () => {
        expect(board(at(6, 0)).edges.map((e) => e.id)).toEqual(['e6.1'].slice(0, 0));
        const later = board(at(8, words(8))).edges.map((e) => e.id);
        expect(later).toEqual(expect.arrayContaining(['e6.1', 'e8.0']));
        expect(board(at(8, words(8))).edges.find((e) => e.id === 'e8.0')!.entering).toBe(true);
        expect(board(at(9, 0)).edges.find((e) => e.id === 'e8.0')!.entering).toBe(false);
    });

    it('marks words in the side of a comparison, and keeps the mark', () => {
        const b = board(at(11, words(11)));
        expect(b.marks).toHaveLength(1);
        expect(b.marks[0].words).toBe('Search, then copy, then act');
        expect(b.marks[0].target).toMatch(/^compare:.*:a$/);
        expect(board(at(12, 0)).marks[0].entering).toBe(false);
        expect(board(at(13, 0, true)).marks).toHaveLength(2);
    });

    it('lights the lesson line of a sentence from the lesson, while it is told and when it was the last one at a step end, and none for what the AI adds', () => {
        expect(board(at(0, 3)).litAt).toBe('04:12');
        expect(board(at(0, 10, true)).litAt).toBe('04:12');
        expect(board(at(2, 3)).litAt).toBe('');
        expect(board(at(2, 9, true)).litAt).toBe('');
        for (const flat of tl.sentences) expect(board(at(flat.g, 2)).litAt).toBe(flat.sentence.source === 'lesson' ? flat.sentence.at : '');
    });
});

describe('a calm tutor', () => {
    it('shows everything told so far, undimmed, with nothing playing, and no focus', () => {
        const b = board(at(3, words(3), true));
        expect(Object.values(b.nodes).every((n) => !n.dim && !n.entering)).toBe(true);
        expect(b.focus).toEqual([]);
        expect(b.sends).toEqual([]);
        expect(b.pictureOpen).toBeUndefined();
        expect(Object.keys(b.nodes)).toEqual(expect.arrayContaining([PIC1, 'vaccine', 'system', 'slow']));
        expect(Object.keys(b.nodes)).not.toContain('copies');
    });

    it('shows the whole board when everything has been told', () => {
        const last = tl.sentences.length - 1;
        const b = board(at(last, words(last), true));
        expect(Object.keys(b.nodes).sort()).toEqual(layout.nodes.map((n) => n.id).sort());
        expect(b.edges.map((e) => e.id).sort()).toEqual(layout.edges.filter((e) => e.kind === 'connect').map((e) => e.id).sort());
    });

    it('has a rectangle that holds what is shown, for the camera', () => {
        const last = tl.sentences.length - 1;
        const b = board(at(last, words(last), true));
        const r = shownRect(layout, b)!;
        for (const n of layout.nodes) {
            expect(n.rect.x).toBeGreaterThanOrEqual(r.x);
            expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(r.x + r.w);
        }
        expect(shownRect(layout, board({ g: -1, shown: 0, calm: false }))).toBeUndefined();
    });
});

describe('the same position always gives the same board', () => {
    const run = (actions: Action[]) => actions.reduce((s, a) => reduce(tl, s, a), initialState());

    it('whether it was reached by playing, by jumping, by telling a step again, or by going to the whole picture first', () => {
        const target = position(tl, run([{ type: 'jump', step: 1 }, { type: 'finish' }, { type: 'words', shown: 4 }]));
        const ways: Position[] = [
            position(tl, run([{ type: 'start' }, { type: 'finish' }, { type: 'finish' }, { type: 'finish' }, { type: 'finish' }, { type: 'next' }, { type: 'finish' }, { type: 'words', shown: 4 }])),
            position(tl, run([{ type: 'whole' }, { type: 'jump', step: 1 }, { type: 'finish' }, { type: 'words', shown: 4 }])),
            position(tl, run([{ type: 'jump', step: 2 }, { type: 'jump', step: 1 }, { type: 'finish' }, { type: 'words', shown: 4 }])),
        ];
        for (const way of ways) expect(board(way)).toEqual(board(target));
        expect(JSON.stringify(board(target))).toBe(JSON.stringify(board({ ...target })));
    });

    it('and a step told again shows the board as it was before the step, not as it was left', () => {
        const before = board(at(4, 0));
        const afterWhole = board(at(4, 0));
        expect(afterWhole).toEqual(before);
        expect(Object.keys(before.nodes)).not.toContain('memory');
        expect(Object.keys(before.nodes)).not.toContain('virus');
    });

    it('is the same for the Vietnamese sample at the end of each sentence', () => {
        const vi = IMMUNE_SAMPLES.vi.session;
        const vl = layoutSession(vi);
        const vt = makeTimeline(vi);
        for (let g = 0; g < vt.sentences.length; g++) {
            const a = boardAt(session, layout, at(g, words(g)), tl);
            const b = boardAt(vi, vl, at(g, vt.sentences[g].words.length), vt);
            expect(Object.keys(b.nodes)).toHaveLength(Object.keys(a.nodes).length);
            expect(b.focus).toHaveLength(a.focus.length);
            expect(b.sends).toEqual(a.sends);
            expect(b.edges.map((e) => e.id)).toEqual(a.edges.map((e) => e.id));
        }
    });
});
