import { describe, expect, it } from 'vitest';
import { getBoardFacts, getCircledPartIds, getLinks, LINK_DISTANCE } from '../facts';
import type { LearnerItem } from '../types';

const parts = [
    { id: 'driver', rect: { x: 0, y: 0, w: 230, h: 88 } },
    { id: 'manager', rect: { x: 470, y: 0, w: 230, h: 88 } },
    { id: 'tasks', rect: { x: 0, y: 176, w: 230, h: 88 } },
];

const ellipse = (x: number, y: number, w: number, h: number): LearnerItem => ({ id: 'e', kind: 'ellipse', color: 'amber', x, y, w, h });
const rect = (x: number, y: number, w: number, h: number): LearnerItem => ({ id: 'r', kind: 'rect', color: 'ink', x, y, w, h });
const arrow = (x1: number, y1: number, x2: number, y2: number, id = 'a'): LearnerItem => ({ id, kind: 'arrow', color: 'blue', x1, y1, x2, y2 });
const marker = (points: [number, number][], id = 'm'): LearnerItem => ({ id, kind: 'marker', color: 'blue', points });

describe('circled parts (F13)', () => {
    it('counts a circle around the centre of a part', () => {
        expect(getCircledPartIds([ellipse(-26, 156, 282, 128)], parts)).toEqual(['tasks']);
    });

    it('counts a rectangle around the centre of a part', () => {
        expect(getCircledPartIds([rect(-10, 160, 260, 120)], parts)).toEqual(['tasks']);
    });

    it('does not count a shape that leaves the centre outside', () => {
        expect(getCircledPartIds([ellipse(-26, 156, 100, 128)], parts)).toEqual([]);
        expect(getCircledPartIds([rect(300, 300, 50, 50)], parts)).toEqual([]);
    });

    it('uses the curve of a circle, not its bounding box', () => {
        // a part centred at (115, 44) sits in the corner of this box, outside the ellipse inscribed in it
        const corner = [{ id: 'p', rect: { x: 85, y: 14, w: 60, h: 60 } }];
        expect(getCircledPartIds([ellipse(100, 30, 300, 300)], corner)).toEqual([]);
        expect(getCircledPartIds([rect(0, 0, 300, 300)], corner)).toEqual(['p']);
    });

    it('counts a closed marker stroke as a circle', () => {
        const ring: [number, number][] = [];
        for (let k = 0; k <= 32; k++) ring.push([115 + Math.cos((k * Math.PI) / 16) * 150, 220 + Math.sin((k * Math.PI) / 16) * 90]);
        expect(getCircledPartIds([marker(ring)], parts)).toEqual(['tasks']);
    });

    it('counts a marker stroke whose ends nearly meet, but not one left open', () => {
        const almost: [number, number][] = [];
        for (let k = 0; k <= 30; k++) almost.push([115 + Math.cos((k * Math.PI) / 16) * 150, 220 + Math.sin((k * Math.PI) / 16) * 90]);
        expect(getCircledPartIds([marker(almost)], parts)).toEqual(['tasks']);
        const arc = almost.slice(0, 18);
        expect(getCircledPartIds([marker(arc)], parts)).toEqual([]);
    });

    it('does not count arrows, text or a straight marker line', () => {
        const items: LearnerItem[] = [
            arrow(-50, 150, 300, 300),
            { id: 't', kind: 'text', color: 'ink', x: 80, y: 200, text: 'hi' },
            marker([[0, 150], [100, 200], [250, 280]]),
        ];
        expect(getCircledPartIds(items, parts)).toEqual([]);
    });

    it('lists each part once, in the order of the parts', () => {
        const items = [ellipse(-26, 156, 282, 128), rect(-30, -30, 300, 150), ellipse(-30, -30, 300, 150)];
        expect(getCircledPartIds(items, parts)).toEqual(['driver', 'tasks']);
    });
});

describe('linked things (F13)', () => {
    it('links two parts when an arrow ends within 24 px of each', () => {
        const links = getLinks([arrow(115, 112, 115, 150)], parts, []);
        expect(links).toEqual([{ from: { kind: 'part', id: 'driver' }, to: { kind: 'part', id: 'tasks' } }]);
    });

    it('measures the distance to the edge of the part, and it is 0 inside', () => {
        expect(LINK_DISTANCE).toBe(24);
        expect(getLinks([arrow(100, 40, 100, 200)], parts, [])).toHaveLength(1);
        // driver's bottom edge is at 88; 112 is exactly 24 away, 113 is 25 away
        expect(getLinks([arrow(115, 112, 115, 176)], parts, [])).toHaveLength(1);
        expect(getLinks([arrow(115, 113, 115, 176)], parts, [])).toHaveLength(0);
    });

    it('does not link when an end is too far, or when both ends are at the same part', () => {
        expect(getLinks([arrow(115, 112, 115, 300)], parts, [])).toEqual([]);
        expect(getLinks([arrow(10, 10, 200, 60)], parts, [])).toEqual([]);
    });

    it('keeps the direction of the arrow', () => {
        const [link] = getLinks([arrow(115, 176, 115, 88)], parts, []);
        expect(link.from).toEqual({ kind: 'part', id: 'tasks' });
        expect(link.to).toEqual({ kind: 'part', id: 'driver' });
    });

    it('picks the nearest thing for an end that is close to two', () => {
        const near = [
            { id: 'near', rect: { x: 0, y: 0, w: 100, h: 100 } },
            { id: 'far', rect: { x: 0, y: 140, w: 100, h: 100 } },
            { id: 'other', rect: { x: 400, y: 0, w: 100, h: 100 } },
        ];
        const [link] = getLinks([arrow(50, 115, 420, 50)], near, []);
        expect(link.from).toEqual({ kind: 'part', id: 'near' });
        expect(link.to).toEqual({ kind: 'part', id: 'other' });
    });

    it('can join a typed note to a part', () => {
        const note: LearnerItem = { id: 'n1', kind: 'text', color: 'blue', x: 272, y: 86, text: 'where do these run??' };
        const links = getLinks([arrow(300, 110, 150, 176, 'a1')], parts, [note]);
        expect(links).toEqual([{ from: { kind: 'note', id: 'n1', text: 'where do these run??' }, to: { kind: 'part', id: 'tasks' } }]);
    });

    it('treats a marker line like an arrow, but not a closed stroke', () => {
        expect(getLinks([marker([[115, 100], [115, 130], [115, 170]])], parts, [])).toHaveLength(1);
        const ring: [number, number][] = [];
        for (let k = 0; k <= 32; k++) ring.push([115 + Math.cos((k * Math.PI) / 16) * 60, 130 + Math.sin((k * Math.PI) / 16) * 60]);
        expect(getLinks([marker(ring)], parts, [])).toEqual([]);
    });

    it('does not depend on the zoom: it reads board coordinates only', () => {
        const items = [arrow(115, 112, 115, 150)];
        expect(getLinks(items, parts, [])).toEqual(getLinks(items, parts, []));
    });

    it('lists the same two things once, however many arrows join them', () => {
        const items = [arrow(115, 112, 115, 150, 'a1'), arrow(100, 100, 100, 160, 'a2')];
        expect(getLinks(items, parts, [])).toHaveLength(1);
    });
});

describe('getBoardFacts', () => {
    it('gathers what is circled and linked, using the parts where they now are', () => {
        const moved = parts.map((p) => (p.id === 'tasks' ? { ...p, rect: { ...p.rect, x: 600, y: 400 } } : p));
        const items = [ellipse(-26, 156, 282, 128), arrow(115, 112, 115, 150)];
        expect(getBoardFacts(items, parts)).toEqual({
            circled: ['tasks'],
            links: [{ from: { kind: 'part', id: 'driver' }, to: { kind: 'part', id: 'tasks' } }],
        });
        expect(getBoardFacts(items, moved)).toEqual({ circled: [], links: [] });
    });

    it('is empty for an empty board', () => {
        expect(getBoardFacts([], parts)).toEqual({ circled: [], links: [] });
    });
});
