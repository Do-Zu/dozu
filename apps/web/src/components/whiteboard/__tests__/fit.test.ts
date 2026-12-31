import { describe, expect, it } from 'vitest';
import { BARS_GAP, FIT_TOP, barsRoom, fitPadding, unionOf, viewToShow } from '../fit';

describe('barsRoom', () => {
    it('is the distance from the bottom of the board to the highest bar, plus a gap', () => {
        // board bottom at 700, one row of bars whose top is at 646
        expect(barsRoom(700, [646, 650])).toBe(54 + BARS_GAP);
    });

    it('takes the highest bar when the bars wrap onto two rows', () => {
        // tools at 299, zoom under them at 361: the tools are the highest
        expect(barsRoom(420, [299, 361])).toBe(121 + BARS_GAP);
    });

    it('grows when a second row appears, so the parts are not left under it', () => {
        expect(barsRoom(420, [299, 361])).toBeGreaterThan(barsRoom(420, [361, 361]));
    });

    it('has a floor of the room the old fit kept when no bar can be measured', () => {
        expect(barsRoom(420, [])).toBe(96);
    });

    it('is never negative, even for a bar measured below the board', () => {
        expect(barsRoom(420, [500])).toBe(BARS_GAP);
    });
});

describe('fitPadding', () => {
    it('keeps the room at the bottom, the top and the sides in pixels', () => {
        expect(fitPadding(80, 700)).toEqual({ top: `${FIT_TOP}px`, bottom: '80px', left: '28px', right: '28px' });
    });

    it('uses the real room for two rows, not the one row of the old fit', () => {
        expect(fitPadding(133, 420).bottom).toBe('133px');
    });

    it('leaves a view of at least 80 px when the board is short', () => {
        // 240 high: top 36, so at most 124 px at the bottom
        expect(fitPadding(200, 240).bottom).toBe('124px');
    });

    it('never goes negative', () => {
        expect(fitPadding(50, 100).bottom).toBe('0px');
    });
});

describe('unionOf', () => {
    it('is nothing for nothing', () => {
        expect(unionOf([])).toBeUndefined();
    });

    it('holds the tutor scene and the learner drawings together', () => {
        expect(unionOf([{ x: 0, y: 0, w: 100, h: 50 }, { x: -20, y: 40, w: 30, h: 100 }, { x: 90, y: 10, w: 60, h: 5 }])).toEqual({ x: -20, y: 0, w: 170, h: 140 });
    });
});

describe('viewToShow', () => {
    const view = { w: 800, h: 600, top: 36, bottom: 100, left: 12, right: 12 };

    it('shows all of the rectangle in the free part of the board', () => {
        const rect = { x: -300, y: 50, w: 2000, h: 900 };
        const v = viewToShow(rect, view);
        expect(rect.w * v.zoom).toBeLessThanOrEqual(view.w - 24);
        expect(rect.h * v.zoom).toBeLessThanOrEqual(view.h - 136);
        expect(rect.x * v.zoom + v.x).toBeGreaterThanOrEqual(12);
        expect((rect.y + rect.h) * v.zoom + v.y).toBeLessThanOrEqual(view.h - 100);
    });

    it('does not zoom in past the most', () => {
        expect(viewToShow({ x: 0, y: 0, w: 10, h: 10 }, view).zoom).toBe(1);
    });
});
