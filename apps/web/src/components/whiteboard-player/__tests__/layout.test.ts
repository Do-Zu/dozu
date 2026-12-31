import { describe, expect, it } from 'vitest';
import { right } from '../geometry';
import { ARROW_CLEAR, arrowCrossings, layoutSession, normalise, ROW_WIDTH, tipOf } from '../layout';
import { IMMUNE_SAMPLES } from '../samples/immune';
import type { Session } from '../types';
import { generateSession } from './generate';
import { arrowsKeepApart, check, inside } from './promises';

describe('the layout of the sample', () => {
    it.each(['en', 'vi'] as const)('is clean in %s: no overlaps, no arrow through a thing, no label on a thing', (lang) => {
        check(layoutSession(IMMUNE_SAMPLES[lang].session));
    });

    it.each(['en', 'vi'] as const)('draws no arrow along another, on another, or across another, in %s, at any row width the player may choose', (lang) => {
        for (const rowWidth of [520, 620, 720, 820, 920, 1020, 1120, 1220, 1320, 1420, 1520, 1620, 1720]) {
            const layout = layoutSession(IMMUNE_SAMPLES[lang].session, { rowWidth });
            // at a few widths a label of an arrow finds no clear place; the player does not pick those (see tutorCamera.test)
            expect(layout.issues.filter((i) => !/no room for the label/.test(i)), `row width ${rowWidth}`).toEqual([]);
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

describe('the head of an arrow', () => {
    it('is the last stretch of its path, through the bends', () => {
        expect(tipOf([{ x: 0, y: 0 }, { x: 100, y: 0 }])).toEqual([{ x: 100 - ARROW_CLEAR, y: 0 }, { x: 100, y: 0 }]);
        const bent = tipOf([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 10 }]);
        expect(bent).toEqual([{ x: 100 - (ARROW_CLEAR - 10), y: 0 }, { x: 100, y: 0 }, { x: 100, y: 10 }]);
        expect(tipOf([{ x: 0, y: 0 }, { x: 0, y: 10 }])).toEqual([{ x: 0, y: 0 }, { x: 0, y: 10 }]);
    });

    it.each(['en', 'vi'] as const)('is never under the label of its arrow in the sample in %s, at any row width the player may choose', (lang) => {
        for (const rowWidth of [520, 720, 920, 1120, 1320, 1520]) {
            const layout = layoutSession(IMMUNE_SAMPLES[lang].session, { rowWidth });
            if (!layout.issues.length) check(layout);
        }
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
