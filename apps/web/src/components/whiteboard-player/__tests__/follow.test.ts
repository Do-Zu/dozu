import { describe, expect, it } from 'vitest';
import type { Rect } from '../geometry';
import { followThings } from '../follow';
import { layoutSession } from '../layout';
import { IMMUNE_SAMPLES } from '../samples/immune';
import { arrangeWhole } from '../wholeLayout';
import { generateSession } from './generate';

const viewport = { w: 1016, h: 502, top: 36, bottom: 82, left: 12, right: 12 };

const sessions = [IMMUNE_SAMPLES.en.session, IMMUNE_SAMPLES.vi.session, generateSession('en', 4, 4, 2), generateSession('vi', 3, 3, 5)];

const middle = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const around = (r: Rect, margin: number): Rect => ({ x: r.x - margin, y: r.y - margin, w: r.w + 2 * margin, h: r.h + 2 * margin });
const shifted = (r: Rect, d: { x: number; y: number }): Rect => ({ ...r, x: r.x + d.x, y: r.y + d.y });

describe('where drawings go with the things', () => {
    it('moves a drawing by the distance between the middles of the thing it is on', () => {
        for (const session of sessions) {
            const steps = layoutSession(session);
            const whole = arrangeWhole(session, viewport).layout;
            const follow = followThings(steps, whole);
            for (const node of steps.nodes) {
                if (node.kind === 'strip' && node.host) continue;
                const now = whole.nodes.find((n) => n.id === node.id)!;
                const want = { x: middle(now.rect).x - middle(node.rect).x, y: middle(now.rect).y - middle(node.rect).y };
                // a mark in a corner of a thing with nothing inside it, a circle around it
                if (node.kind === 'picture' || node.kind === 'card' || node.kind === 'write') {
                    for (const [fx, fy] of [[0.5, 0.5], [0.1, 0.1], [0.9, 0.9]]) {
                        const at: Rect = { x: node.rect.x + node.rect.w * fx - 5, y: node.rect.y + node.rect.h * fy - 5, w: 10, h: 10 };
                        expect(follow.show(at), `${node.id} at ${fx},${fy}`).toEqual(want);
                    }
                }
                expect(follow.show(around(node.rect, 6)), `around ${node.id}`).toEqual(want);
            }
        }
    });

    it('moves a drawing on a chip or a side of a comparison with that chip or side, not with its box', () => {
        for (const session of sessions) {
            const steps = layoutSession(session);
            const whole = arrangeWhole(session, viewport).layout;
            const follow = followThings(steps, whole);
            let seen = 0;
            for (const t of Object.values(steps.targets)) {
                if (t.id === t.node) continue;
                const now = whole.targets[t.id];
                const want = { x: middle(now.rect).x - middle(t.rect).x, y: middle(now.rect).y - middle(t.rect).y };
                expect(follow.show(around(t.rect, 8)), `around ${t.id}`).toEqual(want);
                expect(follow.show({ x: middle(t.rect).x - 3, y: middle(t.rect).y - 3, w: 6, h: 6 }), `a mark on ${t.id}`).toEqual(want);
                seen++;
            }
            expect(seen).toBeGreaterThan(0);
        }
    });

    it('keeps the triangle with its name when the chips come closer, in both languages', () => {
        for (const lang of ['en', 'vi'] as const) {
            const session = IMMUNE_SAMPLES[lang].session;
            const steps = layoutSession(session);
            for (const board of [viewport, { ...viewport, w: 632 }, { ...viewport, w: 568, bottom: 150 }]) {
                const whole = arrangeWhole(session, board).layout;
                const follow = followThings(steps, whole);
                const name = lang === 'en' ? 'triangle' : 'tam giác';
                const chip = Object.values(steps.targets).find((t) => t.id !== t.node && t.label.toLowerCase() === name)!;
                const there = whole.targets[chip.id];
                // a rectangle around the chip and its name, as the learner draws it at the end of step 1
                const drawn: Rect = { x: chip.rect.x - 10, y: chip.rect.y - 10, w: chip.rect.w + 20, h: chip.rect.h + 44 };
                const d = follow.show(drawn);
                const shown = shifted(drawn, d);
                // it is by the chip in the same way: the same distance from its middle
                expect(middle(shown).x - middle(there.rect).x).toBeCloseTo(middle(drawn).x - middle(chip.rect).x);
                expect(middle(shown).y - middle(there.rect).y).toBeCloseTo(middle(drawn).y - middle(chip.rect).y);
                // and no other chip of the search is under it, as far as it was not before
                for (const other of Object.values(whole.targets)) {
                    if (other.id === chip.id || other.id === other.node || other.node !== there.node) continue;
                    const before = Math.min(Math.abs(middle(steps.targets[other.id].rect).x - middle(drawn).x), 1e9);
                    expect(Math.abs(middle(other.rect).x - middle(shown).x) / other.rect.w).toBeGreaterThan(0.5);
                    expect(before).toBeGreaterThan(0);
                }
            }
        }
    });

    it('moves a drawing that covers several chips, or the whole box, with the box', () => {
        for (const session of sessions) {
            const steps = layoutSession(session);
            const whole = arrangeWhole(session, viewport).layout;
            const follow = followThings(steps, whole);
            for (const node of steps.nodes) {
                if (node.kind !== 'strip' || node.host) continue;
                const now = whole.nodes.find((n) => n.id === node.id)!;
                const want = { x: middle(now.rect).x - middle(node.rect).x, y: middle(now.rect).y - middle(node.rect).y };
                const [c0, c1] = [node.chips[0].rect, node.chips[1].rect];
                const two: Rect = { x: c0.x - 4, y: Math.min(c0.y, c1.y) - 4, w: c1.x + c1.w - c0.x + 8, h: Math.max(c0.h, c1.h) + 8 };
                expect(follow.show(two), `two chips of ${node.id}`).toEqual(want);
            }
        }
    });

    it('shows a drawing made in the final picture where it was drawn, and stores it by the same thing in the steps layout, for drawings around and on every thing, chip and side', () => {
        for (const session of sessions) {
            for (const board of [viewport, { ...viewport, w: 632 }]) {
                const steps = layoutSession(session);
                const whole = arrangeWhole(session, board).layout;
                const follow = followThings(steps, whole);
                for (const t of Object.values(whole.targets)) {
                    if (steps.nodes.find((n) => n.id === t.id && n.kind === 'strip' && n.host)) continue;
                    for (const margin of [0, 8, 14, -6]) {
                        const drawn = around(t.rect, margin);
                        const stored = shifted(drawn, follow.keep(drawn));
                        const s = follow.show(stored);
                        expect(stored.x + s.x, `${t.id} margin ${margin}`).toBeCloseTo(drawn.x);
                        expect(stored.y + s.y, `${t.id} margin ${margin}`).toBeCloseTo(drawn.y);
                    }
                }
            }
        }
    });

    it('puts a stored drawing back where it was when it is shown and then moved or drawn on again, for the sample in both languages', () => {
        for (const lang of ['en', 'vi'] as const) {
            const session = IMMUNE_SAMPLES[lang].session;
            const steps = layoutSession(session);
            const whole = arrangeWhole(session, viewport).layout;
            const follow = followThings(steps, whole);
            for (const t of Object.values(steps.targets)) {
                for (const margin of [0, 8]) {
                    const stored = around(t.rect, margin);
                    const shown = shifted(stored, follow.show(stored));
                    const back = shifted(shown, follow.keep(shown));
                    expect(back.x, `${t.id} margin ${margin}`).toBeCloseTo(stored.x);
                    expect(back.y, `${t.id} margin ${margin}`).toBeCloseTo(stored.y);
                }
            }
        }
    });

    it('does not move anything when the arrangements are the same', () => {
        const session = IMMUNE_SAMPLES.en.session;
        const layout = layoutSession(session);
        const follow = followThings(layout, layout);
        for (const t of Object.values(layout.targets)) {
            expect(follow.show(around(t.rect, 8))).toEqual({ x: 0, y: 0 });
            expect(follow.keep(around(t.rect, 8))).toEqual({ x: 0, y: 0 });
        }
    });

    it('leaves a drawing alone when there are no things', () => {
        const empty = layoutSession({ title: 't', steps: [] });
        const follow = followThings(empty, empty);
        expect(follow.show({ x: 5, y: 5, w: 1, h: 1 })).toEqual({ x: 0, y: 0 });
    });
});
