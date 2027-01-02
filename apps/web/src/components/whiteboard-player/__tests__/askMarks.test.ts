import { describe, expect, it } from 'vitest';
import { arrowObstacles, markSide, MARK } from '../askMarks';
import type { Rect } from '../geometry';
import type { SceneLayout } from '../layout';
import { emptyScene } from '../scene';

/** The mark on a part ("Not this one", "Right", "Answer") goes above it, and below it when that would cover the label or the head of an arrow. */
const part: Rect = { x: 200, y: 200, w: 160, h: 60 };
const label = (x: number, y: number): Rect => ({ x, y, w: 90, h: 28 });

describe('the side of a part a mark goes on', () => {
    it('is above when nothing is there', () => {
        expect(markSide(part, [], 1, 120)).toBe('above');
    });

    it('is below when an arrow label is in the place above, and the place below is free', () => {
        expect(markSide(part, [label(240, 150)], 1, 120)).toBe('below');
    });

    it('is above when the label is below', () => {
        expect(markSide(part, [label(240, 270)], 1, 120)).toBe('above');
    });

    it('is above when both sides are taken, for there is no free side', () => {
        expect(markSide(part, [label(240, 150), label(240, 270)], 1, 120)).toBe('above');
    });

    it('is not moved by what is far from the mark', () => {
        expect(markSide(part, [label(240, 20), label(240, 600), label(900, 150)], 1, 120)).toBe('above');
    });

    it('counts the size of the mark on the screen, so it is larger in board units when the zoom is low', () => {
        // at zoom 0.5 the mark is 2 x bigger on the board: a label that is clear at zoom 1 is now under it
        const near = label(240, 150 - 40);
        expect(markSide(part, [near], 1, 120)).toBe('above');
        expect(markSide(part, [near], 0.5, 120)).toBe('below');
        expect(MARK.height).toBeGreaterThan(20);
    });
});

describe('the labels and heads of the arrows that are drawn', () => {
    const layout = {
        edges: [
            { id: 'e1', kind: 'connect', from: 'a', to: 'b', label: 'makes', path: [{ x: 0, y: 0 }, { x: 100, y: 0 }], labelRect: { x: 20, y: -30, w: 60, h: 28 }, first: { g: 0, move: 0 } },
            { id: 'e2', kind: 'connect', from: 'b', to: 'c', label: '', path: [{ x: 0, y: 100 }, { x: 0, y: 200 }], first: { g: 0, move: 1 } },
            { id: 'e3', kind: 'connect', from: 'b', to: 'c', label: 'later', path: [{ x: 0, y: 300 }, { x: 0, y: 400 }], labelRect: { x: 0, y: 340, w: 60, h: 28 }, first: { g: 1, move: 0 } },
        ],
    } as unknown as SceneLayout;
    const scene = { ...emptyScene(), edges: [{ id: 'e1', entering: false, dim: false }, { id: 'e2', entering: false, dim: true }] };

    it('are the label and the head of each arrow that is on the board, and nothing for one that is not', () => {
        const out = arrowObstacles(layout, scene);
        expect(out).toContainEqual({ x: 20, y: -30, w: 60, h: 28 });
        // the head of e1 is at its last point, of e2 too; e3 is not drawn
        const heads = out.filter((r) => r.w !== 60);
        expect(heads).toHaveLength(2);
        expect(heads[0].x).toBeLessThanOrEqual(100);
        expect(heads[0].x + heads[0].w).toBeGreaterThanOrEqual(100);
        expect(out.some((r) => r.y >= 300)).toBe(false);
    });
});
