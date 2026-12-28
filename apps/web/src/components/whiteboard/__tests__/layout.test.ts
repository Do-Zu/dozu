import { describe, expect, it } from 'vitest';
import { edgeGeometry, layoutBoard, partOrder, readingOrder } from '../layout';
import type { BoardView } from '../types';

const part = (id: string, title = id) => ({ id, title, note: '', source: 'lesson' as const, at: '' });
const board = (shape: BoardView['shape'], ids: string[], links: [string, string][] = []): BoardView => ({
    shape,
    question: 'q',
    parts: ids.map((id) => part(id)),
    links: links.map(([from, to]) => ({ from, to, label: '' })),
    slotPartId: ids[ids.length - 1],
});

const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('layoutBoard', () => {
    it('places the four parts of the Spark map around a rectangle, in the order of the links', () => {
        const b = board('map', ['driver', 'manager', 'slot', 'tasks'], [
            ['driver', 'manager'],
            ['manager', 'slot'],
            ['slot', 'tasks'],
            ['driver', 'tasks'],
        ]);
        const boxes = layoutBoard(b);
        expect([boxes.driver.x, boxes.driver.y]).toEqual([0, 0]);
        expect([boxes.manager.x, boxes.manager.y]).toEqual([470, 0]);
        expect([boxes.slot.x, boxes.slot.y]).toEqual([470, 176]);
        expect([boxes.tasks.x, boxes.tasks.y]).toEqual([0, 176]);
    });

    it.each([3, 4, 5, 6, 7])('never overlaps parts, for a map of %i parts', (n) => {
        const ids = Array.from({ length: n }, (_, i) => `p${i}`);
        const links = ids.slice(1).map((id, i) => [ids[i], id] as [string, string]);
        const boxes = Object.values(layoutBoard(board('map', ids, links)));
        expect(boxes).toHaveLength(n);
        for (let i = 0; i < boxes.length; i++)
            for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j])).toBe(false);
    });

    it.each([3, 4, 5, 6, 7])('never overlaps parts, for a chain of %i steps', (n) => {
        const ids = Array.from({ length: n }, (_, i) => `s${i}`);
        const links = ids.slice(1).map((id, i) => [ids[i], id] as [string, string]);
        const boxes = Object.values(layoutBoard(board('steps', ids, links)));
        expect(boxes).toHaveLength(n);
        for (let i = 0; i < boxes.length; i++)
            for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j])).toBe(false);
    });

    it('lays a chain of steps out in one row of up to four, in chain order, whatever the order of the list', () => {
        const b = board('steps', ['c', 'a', 'd', 'b'], [
            ['a', 'b'],
            ['b', 'c'],
            ['c', 'd'],
        ]);
        expect(partOrder(b)).toEqual(['a', 'b', 'c', 'd']);
        const boxes = layoutBoard(b);
        const xs = ['a', 'b', 'c', 'd'].map((id) => boxes[id].x);
        expect(xs).toEqual([...xs].sort((p, q) => p - q));
        expect(new Set(['a', 'b', 'c', 'd'].map((id) => boxes[id].y)).size).toBe(1);
    });

    it('wraps a long chain into a second row that runs back, so the link between the rows is vertical', () => {
        const ids = ['s0', 's1', 's2', 's3', 's4', 's5'];
        const links = ids.slice(1).map((id, i) => [ids[i], id] as [string, string]);
        const boxes = layoutBoard(board('steps', ids, links));
        expect(boxes.s4.y).toBeGreaterThan(boxes.s3.y);
        expect(boxes.s4.x).toBe(boxes.s3.x);
        expect(boxes.s5.x).toBeLessThan(boxes.s4.x);
    });

    it('keeps parts that no link mentions, after the ones that are linked', () => {
        const b = board('steps', ['a', 'lonely', 'b'], [['a', 'b']]);
        expect(partOrder(b)).toEqual(['a', 'b', 'lonely']);
        expect(Object.keys(layoutBoard(b)).sort()).toEqual(['a', 'b', 'lonely']);
    });

    it('ignores links to parts that do not exist and does not loop on a cycle', () => {
        const b = board('map', ['a', 'b', 'c'], [
            ['a', 'ghost'],
            ['a', 'b'],
            ['b', 'c'],
            ['c', 'a'],
        ]);
        expect(partOrder(b)).toEqual(['a', 'b', 'c']);
        expect(Object.keys(layoutBoard(b))).toHaveLength(3);
    });

    it('gives the same layout for the same board', () => {
        const b = board('map', ['a', 'b', 'c', 'd', 'e'], [['a', 'b'], ['b', 'c']]);
        expect(layoutBoard(b)).toEqual(layoutBoard(b));
    });
});

describe('readingOrder', () => {
    it('goes along rows from the top left, then down', () => {
        const order = readingOrder({
            d: { x: 0, y: 176, w: 230, h: 88 },
            b: { x: 470, y: 2, w: 230, h: 88 },
            a: { x: 0, y: 0, w: 230, h: 88 },
            c: { x: 470, y: 176, w: 230, h: 88 },
        });
        expect(order).toEqual(['a', 'b', 'd', 'c']);
    });
});

describe('edgeGeometry', () => {
    const a = { x: 0, y: 0, w: 230, h: 88 };

    it('joins side to side for neighbours in a row, and puts the label between them', () => {
        const b = { x: 470, y: 0, w: 230, h: 88 };
        const g = edgeGeometry(a, b);
        expect(g.start).toEqual({ x: 230, y: 44 });
        expect(g.end.x).toBeLessThan(470);
        expect(g.end.x).toBeGreaterThan(460);
        expect(g.end.y).toBe(44);
        expect(g.label.x).toBeCloseTo((g.start.x + g.end.x) / 2);
        expect(g.path.startsWith('M 230 44')).toBe(true);
        expect(g.head.length).toBeGreaterThan(0);
    });

    it('joins bottom to top for neighbours in a column', () => {
        const b = { x: 0, y: 176, w: 230, h: 88 };
        const g = edgeGeometry(a, b);
        expect(g.start).toEqual({ x: 115, y: 88 });
        expect(g.end.x).toBe(115);
        expect(g.end.y).toBeLessThan(176);
        expect(g.end.y).toBeGreaterThan(166);
    });

    it('follows a part that was moved', () => {
        const before = edgeGeometry(a, { x: 470, y: 0, w: 230, h: 88 });
        const after = edgeGeometry(a, { x: 470, y: 300, w: 230, h: 88 });
        expect(after.end.y).not.toBe(before.end.y);
        expect(after.path).not.toBe(before.path);
    });

    it('joins right to left when the target is on the left', () => {
        const g = edgeGeometry({ x: 470, y: 0, w: 230, h: 88 }, a);
        expect(g.start.x).toBe(470);
        expect(g.end.x).toBeGreaterThan(230);
    });
});
