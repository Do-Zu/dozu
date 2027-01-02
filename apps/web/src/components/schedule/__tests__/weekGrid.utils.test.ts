import { describe, expect, it } from 'vitest';
import { countHours, paintBlock, toFreeTime, toGrid, toggleDay } from '../weekGrid.utils';

const empty = toGrid({});

describe('week grid', () => {
    it('round-trips separate slots, including one that ends at midnight', () => {
        const freeTime = {
            Monday: [
                { startTime: '00:00', endTime: '02:00' },
                { startTime: '22:00', endTime: '24:00' },
            ],
        };
        expect(toFreeTime(toGrid(freeTime))).toEqual(freeTime);
    });

    it('selects only whole hours of a slot', () => {
        const grid = toGrid({ Tuesday: [{ startTime: '07:30', endTime: '11:30' }] });
        expect(toFreeTime(grid)).toEqual({ Tuesday: [{ startTime: '08:00', endTime: '11:00' }] });
    });

    it('reads a missing value as nothing selected', () => {
        expect(countHours(toGrid(null))).toBe(0);
        expect(toFreeTime(empty)).toEqual({});
    });

    it('paints a block dragged in any direction', () => {
        const grid = paintBlock(empty, { day: 2, hour: 10 }, { day: 1, hour: 8 }, true);
        expect(countHours(grid)).toBe(6);
        expect(countHours(paintBlock(grid, { day: 1, hour: 8 }, { day: 1, hour: 10 }, false))).toBe(3);
    });

    it('toggles a whole day', () => {
        const partial = paintBlock(empty, { day: 6, hour: 9 }, { day: 6, hour: 9 }, true);
        const full = toggleDay(partial, 6);
        expect(toFreeTime(full)).toEqual({ Sunday: [{ startTime: '00:00', endTime: '24:00' }] });
        expect(countHours(toggleDay(full, 6))).toBe(0);
    });
});
