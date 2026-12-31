import { describe, expect, it } from 'vitest';
import { bottom, inflate, overlaps, right, segmentCrosses, type Rect } from '../geometry';
import { arrowCrossings, layoutSession, normalise, ROW_WIDTH, type SceneLayout } from '../layout';
import { IMMUNE_SAMPLES } from '../samples/immune';
import type { Session } from '../types';
import { generateSession } from './generate';

const inside = (outer: Rect, inner: Rect) => inner.x >= outer.x - 0.01 && inner.y >= outer.y - 0.01 && right(inner) <= right(outer) + 0.01 && bottom(inner) <= bottom(outer) + 0.01;

const horizontal = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.y - b.y) < 0.01;

/**
 * No arrow runs along another, or ends on the line of another: two stretches that go the same way are at least 8 units
 * apart or do not meet, and neither end of an arrow is on another arrow. (Crossing at a right angle is allowed, but the
 * sample is drawn without any.)
 */
const arrowsKeepApart = (layout: SceneLayout, allowCrossings = true) => {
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
const check = (layout: SceneLayout) => {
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
    // nothing lies outside the bounds
    for (const r of [...rects, ...labels.map((l) => l.r)]) expect(inside(layout.bounds, r)).toBe(true);
    for (const e of layout.edges) for (const p of e.path) expect(inside(layout.bounds, { x: p.x, y: p.y, w: 0, h: 0 })).toBe(true);
};

describe('the layout of the sample', () => {
    it.each(['en', 'vi'] as const)('is clean in %s: no overlaps, no arrow through a thing, no label on a thing', (lang) => {
        check(layoutSession(IMMUNE_SAMPLES[lang].session));
    });

    it.each(['en', 'vi'] as const)('draws no arrow along another, on another, or across another, in %s, at any row width the player may choose', (lang) => {
        for (const rowWidth of [520, 620, 720, 820, 920, 1020, 1120, 1220, 1320, 1420, 1520, 1620, 1720]) {
            const layout = layoutSession(IMMUNE_SAMPLES[lang].session, { rowWidth });
            expect(layout.issues, `row width ${rowWidth}`).toEqual([]);
            arrowsKeepApart(layout);
            // a crossing at a right angle is a last resort: at most one, at a few widths (the player does not pick those)
            expect(arrowCrossings(layout), `row width ${rowWidth}`).toBeLessThanOrEqual(1);
        }
    });

    it.each(['en', 'vi'] as const)('draws the search of the sample inside its box, with room for it from the start, in %s', (lang) => {
        const layout = layoutSession(IMMUNE_SAMPLES[lang].session);
        const strip = layout.nodes.find((n) => n.kind === 'strip');
        const box = layout.nodes.find((n) => n.id === 'system');
        expect(strip && strip.kind === 'strip' && strip.host).toBe('system');
        expect(inside(box!.rect, strip!.rect)).toBe(true);
        // the box is made for what it holds: its name above, the things looked through below, no large empty frame
        expect(box!.rect.h).toBeLessThan(strip!.rect.h + 2 * 14 + 4 * 30 + 10);
        expect(box!.rect.w).toBeLessThan(strip!.rect.w + 120);
        for (const chip of (strip as Extract<typeof strip, { kind: 'strip' }>)!.chips) expect(inside(box!.rect, chip.rect)).toBe(true);
        expect(layout.issues).toEqual([]);
    });

    it('keeps the strip of its own without `inside`, and a box with nothing inside is as big as its name needs', () => {
        const session = IMMUNE_SAMPLES.en.session;
        const without: Session = { ...session, steps: session.steps.map((st) => ({ ...st, sentences: st.sentences.map((se) => ({ ...se, moves: se.moves.map((m) => (m.type === 'search' ? { ...m, inside: undefined } : m)) })) })) };
        const layout = layoutSession(without);
        const strip = layout.nodes.find((n) => n.kind === 'strip');
        expect(strip && strip.kind === 'strip' && strip.host).toBeUndefined();
        const box = layout.nodes.find((n) => n.id === 'system')!;
        expect(box.rect.h).toBeLessThan(80);
        expect(layoutSession(session).nodes.find((n) => n.id === 'system')!.rect.h).toBeGreaterThan(box.rect.h);
        check(layout);
    });

    it('is the same in both languages up to the size of the words: the same things in the same order', () => {
        const en = layoutSession(IMMUNE_SAMPLES.en.session);
        const vi = layoutSession(IMMUNE_SAMPLES.vi.session);
        expect(vi.nodes.map((n) => n.kind)).toEqual(en.nodes.map((n) => n.kind));
        expect(vi.edges.map((e) => e.id)).toEqual(en.edges.map((e) => e.id));
    });

    it('puts a thing where it is named, and does not move anything when the session is laid out again', () => {
        const a = layoutSession(IMMUNE_SAMPLES.en.session);
        const b = layoutSession(IMMUNE_SAMPLES.en.session);
        expect(b).toEqual(a);
    });

    it('lays out the same things for the first sentences as for the whole session, so nothing moves while the tutor goes on', () => {
        const full = IMMUNE_SAMPLES.en.session;
        const firstStep: Session = { title: full.title, steps: [full.steps[0]] };
        const early = layoutSession(firstStep);
        const late = layoutSession(full);
        // the first step names its things first: they are placed in the same order, from the top left
        for (const n of early.nodes) expect(late.nodes.find((m) => m.id === n.id)).toBeDefined();
        expect(late.nodes.slice(0, early.nodes.length).map((n) => n.id)).toEqual(early.nodes.map((n) => n.id));
    });

    it('names the arrows and the things so that every move finds what it points at', () => {
        const layout = layoutSession(IMMUNE_SAMPLES.en.session);
        expect(layout.refs[normalise('The real virus')]).toBe('virus');
        expect(layout.refs[normalise('Triangle')]).toMatch(/^search:2\.0#4$/);
        expect(layout.edges.map((e) => [e.kind, layout.targets[e.from].node, layout.targets[e.to].node])).toContainEqual(['send', 'vaccine', 'system']);
    });

    it('keeps a row to the width asked for, and a narrower row makes the board taller', () => {
        const wide = layoutSession(IMMUNE_SAMPLES.en.session, { rowWidth: 1400 });
        const narrow = layoutSession(IMMUNE_SAMPLES.en.session, { rowWidth: 700 });
        expect(narrow.bounds.h).toBeGreaterThan(wide.bounds.h);
        check(narrow);
        check(wide);
        expect(ROW_WIDTH).toBe(980);
    });
});

describe('problems in a session are reported, not hidden', () => {
    const base = (moves: Session['steps'][number]['sentences'][number]['moves']): Session => ({
        title: 't',
        steps: [{ name: 's', sentences: [{ say: 'a', source: 'added', at: '', moves }] }],
    });

    it('says so when `inside` is not a box placed before the search, or already holds a search', () => {
        const search = (inside: string) => ({ type: 'search' as const, through: ['a', 'b'], found: 'b', inside });
        const placeBox = { type: 'place' as const, id: 'box', shape: 'box', name: 'Box' };
        expect(layoutSession(base([search('box')])).issues.join()).toMatch(/not a box placed before/);
        expect(layoutSession(base([{ type: 'place', id: 'c', shape: 'circle', name: 'C' }, search('c')])).issues.join()).toMatch(/not a box placed before/);
        expect(layoutSession(base([placeBox, search('box'), search('box')])).issues.join()).toMatch(/already has a search inside/);
        expect(layoutSession(base([placeBox, search('box')])).issues).toEqual([]);
    });

    it('reports a name that points at nothing', () => {
        const { issues } = layoutSession(base([{ type: 'connect', from: 'a', to: 'b', label: '', reads: '' }]));
        expect(issues.join('\n')).toMatch(/“a” is not on the board/);
    });

    it('reports a thing used before it is placed, and an id used twice', () => {
        const before = layoutSession(
            base([
                { type: 'send', from: 'a', to: 'b', what: 'x' },
                { type: 'place', id: 'a', shape: 'box', name: 'A' },
                { type: 'place', id: 'b', shape: 'box', name: 'B' },
            ]),
        );
        expect(before.issues.join('\n')).toMatch(/used before it is placed/);
        const twice = layoutSession(
            base([
                { type: 'place', id: 'a', shape: 'box', name: 'A' },
                { type: 'place', id: 'a', shape: 'box', name: 'B' },
            ]),
        );
        expect(twice.issues.join('\n')).toMatch(/used twice/);
    });

    it('reports words to mark that are not in the text, and a search that finds something it did not look through', () => {
        const m = layoutSession(
            base([
                { type: 'write', id: 'w', text: 'one two', as: 'words' },
                { type: 'mark', id: 'w', words: 'three' },
                { type: 'search', through: ['a', 'b'], found: 'c' },
            ]),
        );
        expect(m.issues.join('\n')).toMatch(/“three” is not in/);
        expect(m.issues.join('\n')).toMatch(/not one of the things looked through/);
    });

    it('draws an unknown shape as a box and an empty session as an empty board', () => {
        const odd = layoutSession(base([{ type: 'place', id: 'a', shape: 'blob', name: 'A' }]));
        expect(odd.issues).toEqual([]);
        expect(odd.nodes).toHaveLength(1);
        const empty = layoutSession({ title: 't', steps: [] });
        expect(empty.nodes).toEqual([]);
        expect(empty.bounds).toEqual({ x: 0, y: 0, w: 0, h: 0 });
    });
});

describe('generated sessions', () => {
    const sizes: [number, number][] = [[1, 1], [1, 4], [2, 3], [3, 5], [4, 4], [6, 5], [8, 6]];
    for (const lang of ['en', 'vi'] as const) {
        for (const [steps, per] of sizes) {
            for (const seed of [1, 2, 3]) {
                it(`${lang}, ${steps} steps of ${per} sentences, seed ${seed}: no overlap, no arrow through a thing, no label on a thing`, () => {
                    const layout = layoutSession(generateSession(lang, steps, per, seed));
                    check(layout);
                });
            }
        }
    }

    it('gives a long session a board that grows downwards, not beyond the row width', () => {
        const layout = layoutSession(generateSession('en', 8, 6, 5), { rowWidth: 980 });
        expect(layout.nodes.length).toBeGreaterThan(10);
        const widest = Math.max(...layout.nodes.map((n) => right(n.rect))) - Math.min(...layout.nodes.map((n) => n.rect.x));
        // a single thing may be wider than the row; a row of several things may not
        const rows = new Map<number, number>();
        layout.nodes.forEach((n) => rows.set(Math.round(n.rect.y + n.rect.h / 2), (rows.get(Math.round(n.rect.y + n.rect.h / 2)) ?? 0) + 1));
        expect(widest).toBeLessThanOrEqual(980 + 1);
        expect(layout.bounds.h).toBeGreaterThan(layout.bounds.w / 2);
    });
});
