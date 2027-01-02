import { describe, expect, it } from 'vitest';
import { askGrid, GRID } from '../askGrid';

/** The tiles that stand in for the parts while a question waits (docs/whiteboard-step-questions.md, "Larger parts while a question waits"). */

describe('the columns follow the width of the board', () => {
    it('are as many as fit at 130 px with 10 px between them: 4, 3 and 2 at the three widths of the plan', () => {
        expect(askGrid({ width: 596, height: 330, count: 7 }).columns).toBe(4);
        expect(askGrid({ width: 426, height: 330, count: 7 }).columns).toBe(3);
        expect(askGrid({ width: 334, height: 330, count: 7 }).columns).toBe(2);
    });

    it('change at the width where one more column just fits', () => {
        // n columns need n * 130 + (n - 1) * 10
        expect(askGrid({ width: 549, height: 400, count: 9 }).columns).toBe(3);
        expect(askGrid({ width: 550, height: 400, count: 9 }).columns).toBe(4);
        expect(askGrid({ width: 689, height: 400, count: 9 }).columns).toBe(4);
        expect(askGrid({ width: 690, height: 400, count: 9 }).columns).toBe(5);
    });

    it('are at most 5 and at least 2, at any width', () => {
        expect(askGrid({ width: 3000, height: 400, count: 10 }).columns).toBe(5);
        expect(askGrid({ width: 120, height: 400, count: 10 }).columns).toBe(2);
        expect(askGrid({ width: 0, height: 0, count: 10 }).columns).toBe(2);
    });

    it('are not more than there are parts (3 parts are 3 columns on a wide board), and never fewer than 2', () => {
        expect(askGrid({ width: 900, height: 400, count: 3 }).columns).toBe(3);
        expect(askGrid({ width: 900, height: 400, count: 1 }).columns).toBe(2);
    });
});

describe('the tiles', () => {
    it('share the width left by the margins and the gaps, and leave no tile narrower than 120 px at the widths of the plan', () => {
        for (const width of [596, 426, 334]) {
            const grid = askGrid({ width, height: 330, count: 7 });
            expect(grid.tileWidth * grid.columns + GRID.gap * (grid.columns - 1) + 2 * GRID.pad).toBeCloseTo(width, 5);
            expect(grid.tileWidth).toBeGreaterThanOrEqual(120);
        }
    });

    it('are at most 92 px high when there is room, and share the height of the board by rows', () => {
        expect(askGrid({ width: 596, height: 330, count: 7 }).tileHeight).toBe(92);
        // 10 parts on 3 columns are 4 rows: (306 - 24 - 3 * 10) / 4
        expect(askGrid({ width: 426, height: 306, count: 10 }).tileHeight).toBeCloseTo(63, 5);
    });

    it('are at least 56 px high, and the rows scroll inside the board when they do not fit', () => {
        const low = askGrid({ width: 334, height: 200, count: 10 });
        expect(low.tileHeight).toBe(56);
        expect(low.scrolls).toBe(true);
        expect(askGrid({ width: 596, height: 330, count: 7 }).scrolls).toBe(false);
    });

    it('share the height: the grid is as high as the board, or as the rows at their highest when that is less', () => {
        // 10 parts on 3 columns: the board holds less than 4 rows of 92 px
        expect(askGrid({ width: 465, height: 305, count: 10 }).gridHeight).toBe(305);
        // 3 parts on 2 columns: 2 rows of 92 px, a gap and the padding of 12 px
        expect(askGrid({ width: 334, height: 600, count: 3 }).gridHeight).toBe(2 * 92 + 10 + 24);
        expect(askGrid({ width: 596, height: 330, count: 7 }).gridHeight).toBe(2 * 92 + 10 + 24);
    });

    it('have a name of 16 px, and of 15 px where they are lower than 72 px', () => {
        expect(askGrid({ width: 596, height: 330, count: 7 }).fontSize).toBe(16);
        expect(askGrid({ width: 426, height: 306, count: 10 }).fontSize).toBe(15);
        expect(askGrid({ width: 334, height: 200, count: 10 }).fontSize).toBe(15);
    });

    it('count their rows', () => {
        expect(askGrid({ width: 596, height: 330, count: 7 }).rows).toBe(2);
        expect(askGrid({ width: 334, height: 330, count: 7 }).rows).toBe(4);
    });
});
