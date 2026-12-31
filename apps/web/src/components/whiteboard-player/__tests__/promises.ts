import { expect } from 'vitest';
import { bottom, inflate, overlaps, right, segmentCrosses, type Rect } from '../geometry';
import { tipOf, type SceneLayout } from '../layout';

export const inside = (outer: Rect, inner: Rect) => inner.x >= outer.x - 0.01 && inner.y >= outer.y - 0.01 && right(inner) <= right(outer) + 0.01 && bottom(inner) <= bottom(outer) + 0.01;

const horizontal = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.y - b.y) < 0.01;

/**
 * No arrow runs along another, or ends on the line of another: two stretches that go the same way are at least 8 units
 * apart or do not meet, and neither end of an arrow is on another arrow. (Crossing at a right angle is allowed, but the
 * sample is drawn without any.)
 */
export const arrowsKeepApart = (layout: SceneLayout, allowCrossings = true) => {
    const paths = layout.edges.map((e) => e.path).filter((p) => p.length >= 2);
    let crossings = 0;
    for (let i = 0; i < paths.length; i++) {
        for (let j = i + 1; j < paths.length; j++) {
            const [a, b] = [paths[i], paths[j]];
            for (let p = 1; p < a.length; p++) {
                for (let q = 1; q < b.length; q++) {
                    const [a1, a2, b1, b2] = [a[p - 1], a[p], b[q - 1], b[q]];
                    if (horizontal(a1, a2) === horizontal(b1, b2)) {
                        const hz = horizontal(a1, a2);
                        const gap = hz ? Math.abs(a1.y - b1.y) : Math.abs(a1.x - b1.x);
                        const lo = hz ? Math.max(Math.min(a1.x, a2.x), Math.min(b1.x, b2.x)) : Math.max(Math.min(a1.y, a2.y), Math.min(b1.y, b2.y));
                        const hi = hz ? Math.min(Math.max(a1.x, a2.x), Math.max(b1.x, b2.x)) : Math.min(Math.max(a1.y, a2.y), Math.max(b1.y, b2.y));
                        expect(gap >= 8 || hi - lo <= 0, `arrows ${layout.edges[i].id} and ${layout.edges[j].id} share a stretch`).toBe(true);
                    } else {
                        const h = horizontal(a1, a2) ? [a1, a2, b1, b2] : [b1, b2, a1, a2];
                        const hit = h[2].x >= Math.min(h[0].x, h[1].x) && h[2].x <= Math.max(h[0].x, h[1].x) && h[0].y >= Math.min(h[2].y, h[3].y) && h[0].y <= Math.max(h[2].y, h[3].y);
                        if (hit) crossings++;
                    }
                }
            }
            for (const end of [a[0], a[a.length - 1]]) {
                for (let q = 1; q < b.length; q++) {
                    const on = end.x >= Math.min(b[q - 1].x, b[q].x) - 3 && end.x <= Math.max(b[q - 1].x, b[q].x) + 3 && end.y >= Math.min(b[q - 1].y, b[q].y) - 3 && end.y <= Math.max(b[q - 1].y, b[q].y) + 3;
                    expect(on, `an end of ${layout.edges[i].id} is on ${layout.edges[j].id}`).toBe(false);
                }
            }
            for (const end of [b[0], b[b.length - 1]]) {
                for (let p = 1; p < a.length; p++) {
                    const on = end.x >= Math.min(a[p - 1].x, a[p].x) - 3 && end.x <= Math.max(a[p - 1].x, a[p].x) + 3 && end.y >= Math.min(a[p - 1].y, a[p].y) - 3 && end.y <= Math.max(a[p - 1].y, a[p].y) + 3;
                    expect(on, `an end of ${layout.edges[j].id} is on ${layout.edges[i].id}`).toBe(false);
                }
            }
        }
    }
    if (!allowCrossings) expect(crossings, 'crossings of arrows').toBe(0);
};

/** Everything the layout promises, checked again from its result alone. */
export const check = (layout: SceneLayout) => {
    expect(layout.issues).toEqual([]);
    const rects = layout.nodes.map((n) => n.rect);
    // no two things overlap
    // (a search drawn inside a box is inside it, and has no place of its own)
    const hostOf = (n: SceneLayout['nodes'][number]) => (n.kind === 'strip' ? n.host : undefined);
    for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
            const [p, q] = [layout.nodes[i], layout.nodes[j]];
            if (hostOf(p) === q.id || hostOf(q) === p.id) continue;
            expect(overlaps(rects[i], rects[j]), `${p.id} and ${q.id}`).toBe(false);
        }
    }
    for (const n of layout.nodes) {
        const host = hostOf(n);
        if (host) expect(inside(layout.nodes.find((h) => h.id === host)!.rect, n.rect), `${n.id} inside ${host}`).toBe(true);
    }
    // chips and sides of a comparison are inside their thing, and do not overlap each other
    for (const n of layout.nodes) {
        if (n.kind === 'strip') {
            n.chips.forEach((c, i) => {
                expect(inside(n.rect, c.rect)).toBe(true);
                n.chips.slice(i + 1).forEach((d) => expect(overlaps(c.rect, d.rect)).toBe(false));
            });
        }
        if (n.kind === 'compare') {
            n.cards.forEach((c) => expect(inside(n.rect, c.rect)).toBe(true));
            expect(overlaps(n.cards[0].rect, n.cards[1].rect)).toBe(false);
        }
        if (n.kind === 'picture') expect(inside({ x: 0, y: 0, w: n.rect.w, h: n.rect.h }, n.tile)).toBe(true);
    }
    arrowsKeepApart(layout);
    // no arrow crosses a thing it does not join, and every arrow is straight lines at right angles
    for (const e of layout.edges) {
        expect(e.path.length).toBeGreaterThanOrEqual(2);
        const ends = new Set([layout.targets[e.from].node, layout.targets[e.to].node]);
        for (let i = 1; i < e.path.length; i++) {
            const [a, b] = [e.path[i - 1], e.path[i]];
            expect(a.x === b.x || a.y === b.y, `${e.id} bends at an angle`).toBe(true);
            for (const n of layout.nodes) if (!ends.has(n.id)) expect(segmentCrosses(a, b, inflate(n.rect, 2)), `${e.id} crosses ${n.id}`).toBe(false);
        }
        // it starts at the edge of one end and stops at the other
        const [from, to] = [layout.targets[layout.targets[e.from].node].rect, layout.targets[layout.targets[e.to].node].rect];
        const first = e.path[0];
        const last = e.path[e.path.length - 1];
        const onEdge = (p: { x: number; y: number }, r: Rect, slack: number) => p.x >= r.x - slack && p.x <= right(r) + slack && p.y >= r.y - slack && p.y <= bottom(r) + slack;
        expect(onEdge(first, inflate(from, 1), 1)).toBe(true);
        expect(onEdge(last, inflate(to, 8), 0)).toBe(true);
    }
    // no label overlaps a thing or another label
    const labels = layout.edges.flatMap((e) => (e.labelRect ? [{ id: e.id, r: e.labelRect }] : []));
    for (const l of labels) {
        for (const n of layout.nodes) expect(overlaps(l.r, n.rect), `label of ${l.id} over ${n.id}`).toBe(false);
        for (const m of labels) if (m.id !== l.id) expect(overlaps(l.r, m.r), `labels of ${l.id} and ${m.id}`).toBe(false);
    }
    // a label leaves the head of its arrow and a short piece of line before it, so the direction reads
    for (const e of layout.edges) {
        if (!e.labelRect) continue;
        const tip = tipOf(e.path);
        tip.slice(1).forEach((q, k) => expect(segmentCrosses(tip[k], q, e.labelRect!), `the label of ${e.id} covers its arrowhead`).toBe(false));
    }
    // nothing lies outside the bounds
    for (const r of [...rects, ...labels.map((l) => l.r)]) expect(inside(layout.bounds, r)).toBe(true);
    for (const e of layout.edges) for (const p of e.path) expect(inside(layout.bounds, { x: p.x, y: p.y, w: 0, h: 0 })).toBe(true);
};

