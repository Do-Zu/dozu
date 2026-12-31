import { describe, expect, it } from 'vitest';
import type { Rect } from '../geometry';
import { followThings } from '../follow';
import { layoutSession } from '../layout';
import { IMMUNE_SAMPLES } from '../samples/immune';
import { arrangeWhole } from '../wholeLayout';
import { generateSession } from './generate';

const viewport = { w: 1016, h: 502, top: 36, bottom: 82, left: 12, right: 12 };

const sessions = [IMMUNE_SAMPLES.en.session, IMMUNE_SAMPLES.vi.session, generateSession('en', 4, 4, 2), generateSession('vi', 3, 3, 5)];

describe('where drawings go with the things', () => {
    it('moves a drawing by the same distance as the thing it is on, wherever on the thing it is', () => {
        for (const session of sessions) {
            const steps = layoutSession(session);
            const whole = arrangeWhole(session, viewport).layout;
            const follow = followThings(steps, whole);
            for (const node of steps.nodes) {
                if (node.kind === 'strip' && node.host) continue;
                const now = whole.nodes.find((n) => n.id === node.id)!;
                const want = { x: now.rect.x - node.rect.x, y: now.rect.y - node.rect.y };
                // a circle around it, a line through it, a mark on its corners
                for (const [fx, fy] of [[0.5, 0.5], [0.1, 0.1], [0.9, 0.9], [0.1, 0.9], [0.5, 0.1]]) {
                    const at: Rect = { x: node.rect.x + node.rect.w * fx - 5, y: node.rect.y + node.rect.h * fy - 5, w: 10, h: 10 };
                    expect(follow.show(at), `${node.id} at ${fx},${fy}`).toEqual(want);
                }
            }
        }
    });

    it('shows a drawing made in the final picture by the same thing when the steps are told again, and back', () => {
        for (const session of sessions) {
            const steps = layoutSession(session);
            const whole = arrangeWhole(session, viewport).layout;
            const follow = followThings(steps, whole);
            for (const node of whole.nodes) {
                if (node.kind === 'strip' && node.host) continue;
                // drawn in the final picture: around the thing, and a little off it
                for (const margin of [0, 14, -8]) {
                    const drawn: Rect = { x: node.rect.x - margin, y: node.rect.y - margin, w: node.rect.w + 2 * margin, h: node.rect.h + 2 * margin };
                    const k = follow.keep(drawn);
                    const stored: Rect = { ...drawn, x: drawn.x + k.x, y: drawn.y + k.y };
                    // by the same thing in the step layout
                    const was = steps.nodes.find((n) => n.id === node.id)!;
                    expect(stored.x - (drawn.x - node.rect.x + was.rect.x)).toBeCloseTo(0);
                    expect(stored.y - (drawn.y - node.rect.y + was.rect.y)).toBeCloseTo(0);
                    // and shown again in the final picture: exactly where it was drawn
                    const s = follow.show(stored);
                    expect(stored.x + s.x, `${node.id} margin ${margin}`).toBeCloseTo(drawn.x);
                    expect(stored.y + s.y, `${node.id} margin ${margin}`).toBeCloseTo(drawn.y);
                }
            }
        }
    });

    it('does not move anything when the arrangements are the same', () => {
        const session = IMMUNE_SAMPLES.en.session;
        const layout = layoutSession(session);
        const follow = followThings(layout, layout);
        expect(follow.show({ x: 10, y: 10, w: 40, h: 40 })).toEqual({ x: 0, y: 0 });
        expect(follow.keep({ x: 10, y: 10, w: 40, h: 40 })).toEqual({ x: 0, y: 0 });
    });

    it('leaves a drawing alone when there are no things', () => {
        const empty = layoutSession({ title: 't', steps: [] });
        const follow = followThings(empty, empty);
        expect(follow.show({ x: 5, y: 5, w: 1, h: 1 })).toEqual({ x: 0, y: 0 });
    });
});
