import { beforeEach, describe, expect, it } from 'vitest';
import { createBoardStore, HISTORY_LIMIT, MAX_ITEMS, MAX_TEXT, type BoardStore } from '../boardStore';
import type { LearnerItemDraft } from '../types';

let clock = 0;
let n = 0;
const make = (saved?: unknown): BoardStore =>
    createBoardStore({ saved, now: () => clock, makeId: () => `id${++n}` });

const text = (t = 'hello', x = 0, y = 0): LearnerItemDraft => ({ kind: 'text', color: 'ink', x, y, text: t });
const box = (x = 0, y = 0): LearnerItemDraft => ({ kind: 'rect', color: 'blue', x, y, w: 40, h: 30 });

beforeEach(() => {
    clock = 0;
    n = 0;
});

describe('items', () => {
    it('adds an item with an id and returns it', () => {
        const s = make();
        const item = s.getState().addItem(text('a'));
        expect(item?.id).toBe('id1');
        expect(s.getState().items).toHaveLength(1);
    });

    it('starts with Select as the tool, and returns to it after adding a shape or text', () => {
        const s = make();
        expect(s.getState().tool).toBe('select');
        s.getState().setTool('rect');
        s.getState().addItem(box());
        expect(s.getState().tool).toBe('select');
        s.getState().setTool('text');
        s.getState().addItem(text());
        expect(s.getState().tool).toBe('select');
    });

    it('keeps the marker tool after a stroke, as a person draws several', () => {
        const s = make();
        s.getState().setTool('marker');
        s.getState().addItem({ kind: 'marker', color: 'ink', points: [[0, 0], [5, 5]] });
        expect(s.getState().tool).toBe('marker');
    });

    it('selects the item it adds', () => {
        const s = make();
        const item = s.getState().addItem(box())!;
        expect(s.getState().selectedId).toBe(item.id);
    });

    it('stops at 200 items and says so', () => {
        const s = make();
        for (let i = 0; i < MAX_ITEMS; i++) expect(s.getState().addItem(box(i, 0))).not.toBeNull();
        expect(s.getState().addItem(box())).toBeNull();
        expect(s.getState().items).toHaveLength(200);
        expect(s.getState().full).toBe(true);
    });

    it('allows adding again after an item is deleted', () => {
        const s = make();
        for (let i = 0; i < MAX_ITEMS; i++) s.getState().addItem(box(i, 0));
        s.getState().removeItem('id7');
        expect(s.getState().full).toBe(false);
        expect(s.getState().addItem(box())).not.toBeNull();
    });

    it('cuts a text at 500 characters, when added and when edited', () => {
        const s = make();
        const item = s.getState().addItem(text('x'.repeat(900)))!;
        expect((s.getState().items[0] as { text: string }).text).toHaveLength(MAX_TEXT);
        s.getState().updateItem(item.id, { text: 'y'.repeat(600) });
        expect((s.getState().items[0] as { text: string }).text).toHaveLength(500);
    });

    it('counts a Vietnamese letter as one character, composed or not', () => {
        const s = make();
        const composed = 'ế'.repeat(500);
        const decomposed = 'e\u0302\u0301'.repeat(10);
        s.getState().addItem(text(composed + 'z'));
        expect(Array.from((s.getState().items[0] as { text: string }).text)).toHaveLength(500);
        const t2 = s.getState().addItem(text(decomposed))!;
        expect((s.getState().items.find((i) => i.id === t2.id) as { text: string }).text).toBe(decomposed);
    });

    it('changes the colour of an item and of the next one drawn', () => {
        const s = make();
        const item = s.getState().addItem(box())!;
        s.getState().updateItem(item.id, { color: 'green' });
        expect(s.getState().items[0].color).toBe('green');
        s.getState().setColor('amber');
        expect(s.getState().color).toBe('amber');
    });

    it('deletes an item and clears the selection that pointed at it', () => {
        const s = make();
        const item = s.getState().addItem(box())!;
        s.getState().removeItem(item.id);
        expect(s.getState().items).toHaveLength(0);
        expect(s.getState().selectedId).toBeNull();
    });

    it('never deletes a part of the tutor, and ignores an id it does not know', () => {
        const s = make();
        s.getState().addItem(box());
        s.getState().removeItem('driver');
        s.getState().removeItem('nope');
        expect(s.getState().items).toHaveLength(1);
        expect(s.getState().past).toHaveLength(1);
    });

    it('never edits a part of the tutor through updateItem', () => {
        const s = make();
        s.getState().updateItem('driver', { text: 'x' } as never);
        expect(s.getState().items).toHaveLength(0);
        expect(s.getState().past).toHaveLength(0);
    });
});

describe('a marker stroke longer than one item may be', () => {
    const line = (n: number): [number, number][] => Array.from({ length: n }, (_, i) => [i, i % 2]);
    const strokes = (s: BoardStore) => s.getState().items.map((i) => (i.kind === 'marker' ? i.points : []));

    it('is kept as strokes the Local Service takes (5,000 points each), with nothing drawn left out', () => {
        const s = make();
        const drawn = line(12_000);
        s.getState().addItem({ kind: 'marker', color: 'ink', points: drawn });
        const pieces = strokes(s);
        expect(pieces.map((p) => p.length)).toEqual([5000, 5000, 2002]);
        // each piece starts where the last one ended, so the line has no gap
        expect([...pieces[0], ...pieces[1].slice(1), ...pieces[2].slice(1)]).toEqual(drawn);
    });

    it('is one change to undo', () => {
        const s = make();
        s.getState().addItem({ kind: 'marker', color: 'ink', points: line(5001) });
        expect(strokes(s).map((p) => p.length)).toEqual([5000, 2]);
        s.getState().undo();
        expect(s.getState().items).toEqual([]);
    });

    it('is kept when the board is opened again', () => {
        const s = make();
        s.getState().addItem({ kind: 'marker', color: 'ink', points: line(6000) });
        expect(strokes(make(s.getState().toSaved())).map((p) => p.length)).toEqual([5000, 1001]);
    });
});

describe('moving', () => {
    it('moves a part by remembering where it was put, and an item by its corner', () => {
        const s = make();
        const item = s.getState().addItem(box(10, 20))!;
        s.getState().moveTo('driver', { x: 100, y: 50 });
        s.getState().moveTo(item.id, { x: 30, y: 40 });
        expect(s.getState().moved.driver).toEqual({ x: 100, y: 50 });
        expect(s.getState().items[0]).toMatchObject({ x: 30, y: 40 });
    });

    it('moves an arrow and a marker stroke as a whole', () => {
        const s = make();
        const a = s.getState().addItem({ kind: 'arrow', color: 'ink', x1: 10, y1: 10, x2: 50, y2: 30 })!;
        const m = s.getState().addItem({ kind: 'marker', color: 'ink', points: [[20, 20], [30, 40], [60, 10]] })!;
        s.getState().moveTo(a.id, { x: 110, y: 110 });
        s.getState().moveTo(m.id, { x: 120, y: 120 });
        expect(s.getState().items[0]).toMatchObject({ x1: 110, y1: 110, x2: 150, y2: 130 });
        expect(s.getState().items[1]).toMatchObject({ points: [[120, 130], [130, 150], [160, 120]] });
    });

    it('records one change for a whole drag', () => {
        const s = make();
        s.getState().moveTo('driver', { x: 1, y: 1 });
        const before = s.getState().past.length;
        s.getState().beginGesture();
        for (let i = 0; i < 40; i++) s.getState().moveTo('driver', { x: i, y: i });
        s.getState().endGesture();
        expect(s.getState().past.length).toBe(before + 1);
        s.getState().undo();
        expect(s.getState().moved.driver).toEqual({ x: 1, y: 1 });
    });

    it('records nothing for a drag that moved nothing', () => {
        const s = make();
        s.getState().beginGesture();
        s.getState().endGesture();
        expect(s.getState().past).toHaveLength(0);
    });

    it('joins arrow-key steps on one thing that come quickly into one change', () => {
        const s = make();
        for (let i = 1; i <= 6; i++) {
            clock += 100;
            s.getState().moveTo('driver', { x: i * 5, y: 0 }, { join: 'keys' });
        }
        expect(s.getState().past).toHaveLength(1);
        clock += 2000;
        s.getState().moveTo('driver', { x: 100, y: 0 }, { join: 'keys' });
        expect(s.getState().past).toHaveLength(2);
        clock += 100;
        s.getState().moveTo('manager', { x: 100, y: 0 }, { join: 'keys' });
        expect(s.getState().past).toHaveLength(3);
    });
});

describe('undo and redo', () => {
    it('undoes and redoes adding, moving and deleting', () => {
        const s = make();
        const item = s.getState().addItem(box())!;
        s.getState().moveTo('driver', { x: 9, y: 9 });
        s.getState().removeItem(item.id);
        s.getState().undo();
        expect(s.getState().items).toHaveLength(1);
        s.getState().undo();
        expect(s.getState().moved.driver).toBeUndefined();
        s.getState().undo();
        expect(s.getState().items).toHaveLength(0);
        s.getState().redo();
        s.getState().redo();
        s.getState().redo();
        expect(s.getState().items).toHaveLength(0);
        expect(s.getState().moved.driver).toEqual({ x: 9, y: 9 });
    });

    it('does nothing when there is nothing to undo or redo', () => {
        const s = make();
        expect(s.getState().undo()).toBe(false);
        expect(s.getState().redo()).toBe(false);
    });

    it('drops the redo steps when something new is done', () => {
        const s = make();
        s.getState().addItem(box());
        s.getState().undo();
        expect(s.getState().canRedo()).toBe(true);
        s.getState().addItem(box());
        expect(s.getState().canRedo()).toBe(false);
    });

    it('keeps the last 50 changes and no more', () => {
        const s = make();
        for (let i = 0; i < 60; i++) s.getState().moveTo('driver', { x: i, y: 0 });
        expect(HISTORY_LIMIT).toBe(50);
        let undone = 0;
        while (s.getState().undo()) undone++;
        expect(undone).toBe(50);
        expect(s.getState().moved.driver).toEqual({ x: 9, y: 0 });
    });

    it('undoes a text edit as one change', () => {
        const s = make();
        const t = s.getState().addItem(text('one'))!;
        s.getState().updateItem(t.id, { text: 'two' });
        s.getState().undo();
        expect((s.getState().items[0] as { text: string }).text).toBe('one');
    });

    it('clears a selection that undo made impossible', () => {
        const s = make();
        s.getState().addItem(box());
        expect(s.getState().selectedId).toBe('id1');
        s.getState().undo();
        expect(s.getState().selectedId).toBeNull();
    });

    it('keeps a selected tutor part selected through undo', () => {
        const s = make();
        s.getState().select('driver');
        s.getState().moveTo('driver', { x: 5, y: 5 });
        s.getState().undo();
        expect(s.getState().selectedId).toBe('driver');
    });

    it('does not put selection, tool or colour into history', () => {
        const s = make();
        s.getState().setTool('rect');
        s.getState().setColor('green');
        s.getState().select('driver');
        expect(s.getState().past).toHaveLength(0);
    });

    it('records one change for an erasing stroke that removes several items', () => {
        const s = make();
        s.getState().addItem(box());
        s.getState().addItem(box());
        s.getState().addItem(box());
        const before = s.getState().past.length;
        s.getState().beginGesture();
        s.getState().removeItem('id1');
        s.getState().removeItem('id2');
        s.getState().endGesture();
        expect(s.getState().past.length).toBe(before + 1);
        s.getState().undo();
        expect(s.getState().items).toHaveLength(3);
    });
});

describe('saving and loading (the data model of step 5)', () => {
    it('writes the items and the moved parts, and nothing of the history or the tool', () => {
        const s = make();
        s.getState().addItem(text('note', 5, 6));
        s.getState().moveTo('driver', { x: 7, y: 8 });
        s.getState().setTool('arrow');
        const saved = s.getState().toSaved();
        expect(saved).toEqual({
            format: 1,
            items: [{ id: 'id1', kind: 'text', color: 'ink', x: 5, y: 6, text: 'note' }],
            moved: { driver: { x: 7, y: 8 } },
        });
        expect(JSON.parse(JSON.stringify(saved))).toEqual(saved);
    });

    it('comes back the same from what it wrote, with an empty history', () => {
        const a = make();
        a.getState().addItem(box(1, 2));
        a.getState().addItem({ kind: 'marker', color: 'amber', points: [[0, 0], [1, 1]] });
        a.getState().moveTo('manager', { x: 3, y: 4 });
        const b = make(JSON.parse(JSON.stringify(a.getState().toSaved())));
        expect(b.getState().toSaved()).toEqual(a.getState().toSaved());
        expect(b.getState().past).toHaveLength(0);
        expect(b.getState().tool).toBe('select');
    });

    it('survives being used by a new store, as when the board is resized or the lesson is hidden (F14)', () => {
        const a = make();
        for (let i = 0; i < 25; i++) a.getState().addItem(box(i, i));
        const b = make(a.getState().toSaved());
        expect(b.getState().items).toHaveLength(25);
    });

    it('discards a format it does not know, and bad entries, instead of guessing', () => {
        expect(make({ format: 2, items: [{ id: 'x', kind: 'rect', color: 'ink', x: 0, y: 0, w: 1, h: 1 }], moved: {} }).getState().items).toHaveLength(0);
        expect(make('nonsense').getState().items).toHaveLength(0);
        expect(make(null).getState().items).toHaveLength(0);
        const s = make({
            format: 1,
            items: [
                { id: 'ok', kind: 'rect', color: 'ink', x: 0, y: 0, w: 10, h: 10 },
                { id: 'nan', kind: 'rect', color: 'ink', x: NaN, y: 0, w: 10, h: 10 },
                { id: 'kind', kind: 'star', color: 'ink', x: 0, y: 0 },
                { id: 'colour', kind: 'rect', color: 'pink', x: 0, y: 0, w: 1, h: 1 },
                { id: 'ok', kind: 'rect', color: 'ink', x: 5, y: 5, w: 1, h: 1 },
            ],
            moved: { driver: { x: 1, y: 2 }, bad: { x: 'a', y: 2 } },
        });
        expect(s.getState().items.map((i) => i.id)).toEqual(['ok']);
        expect(s.getState().moved).toEqual({ driver: { x: 1, y: 2 } });
    });

    it('cuts a saved board that is over the limits', () => {
        const items = Array.from({ length: 260 }, (_, i) => ({ id: `i${i}`, kind: 'text', color: 'ink', x: 0, y: 0, text: 'z'.repeat(800) }));
        const s = make({ format: 1, items, moved: {} });
        expect(s.getState().items).toHaveLength(200);
        expect((s.getState().items[0] as { text: string }).text).toHaveLength(500);
    });
});
