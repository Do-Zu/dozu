import { describe, expect, it } from 'vitest';
import { arrowObstacles, markShift, markSide, partInView, MARK } from '../askMarks';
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

describe('a mark at the edge of the board', () => {
    const view: Rect = { x: 0, y: 0, w: 600, h: 400 };

    it('goes below a part at the top edge, where above would be out of view', () => {
        expect(markSide({ x: 200, y: 10, w: 160, h: 60 }, [], 1, 120, view)).toBe('below');
    });

    it('stays above when there is room', () => {
        expect(markSide({ x: 200, y: 200, w: 160, h: 60 }, [], 1, 120, view)).toBe('above');
    });

    it('is above, and not moved, when neither side is in view', () => {
        expect(markSide({ x: 200, y: 0, w: 160, h: 400 }, [], 1, 120, view)).toBe('above');
    });

    it('moves along so that it is not cut at the right or at the left edge', () => {
        const right = markShift({ x: 540, y: 200, w: 60, h: 60 }, 'above', 1, 120, view);
        expect(right).toBeLessThan(0);
        expect(570 + right + 60).toBeLessThanOrEqual(600);
        const left = markShift({ x: 0, y: 200, w: 40, h: 60 }, 'above', 1, 120, view);
        expect(left).toBeGreaterThan(0);
        expect(markShift({ x: 200, y: 200, w: 160, h: 60 }, 'above', 1, 120, view)).toBe(0);
    });

    it('counts the shift in px on the screen, whatever the zoom', () => {
        const wide: Rect = { x: 0, y: 0, w: 1200, h: 800 };
        expect(markShift({ x: 1100, y: 400, w: 100, h: 60 }, 'above', 0.5, 120, wide)).toBeLessThan(0);
    });

    it('does not move when nothing is known of what is in view', () => {
        expect(markShift({ x: 1100, y: 400, w: 100, h: 60 }, 'above', 1, 120)).toBe(0);
    });
});

describe('a mark on a part that is out of view', () => {
    const view: Rect = { x: 0, y: 0, w: 600, h: 400 };

    it('is drawn when the part is in view', () => {
        expect(partInView({ x: 200, y: 200, w: 160, h: 60 }, view)).toBe(true);
    });

    it('is drawn when most of the part is in view', () => {
        // 120 of 160 px in view
        expect(partInView({ x: -40, y: 200, w: 160, h: 60 }, view)).toBe(true);
    });

    it('is not drawn when the part is mostly out of view, so it cannot float over another part', () => {
        // 30 of 160 px in view
        expect(partInView({ x: -130, y: 200, w: 160, h: 60 }, view)).toBe(false);
        expect(partInView({ x: 200, y: -50, w: 160, h: 60 }, view)).toBe(false);
    });

    it('is not drawn when the part is wholly out of view', () => {
        expect(partInView({ x: 700, y: 200, w: 160, h: 60 }, view)).toBe(false);
    });

    it('is drawn when nothing is known of what is in view', () => {
        expect(partInView({ x: 700, y: 200, w: 160, h: 60 }, undefined)).toBe(true);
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
