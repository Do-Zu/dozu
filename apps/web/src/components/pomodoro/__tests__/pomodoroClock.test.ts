import { describe, expect, it } from 'vitest';
import { readTimer } from '../pomodoroClock';

const start = { at: 1_000_000, seconds: 45 * 60 };

describe('readTimer', () => {
    it('counts down by elapsed time, however few ticks ran', () => {
        expect(readTimer(start, 'countdown', start.at + 10 * 60_000)).toBe(35 * 60);
    });

    it('is finished when the computer slept past the end', () => {
        expect(readTimer(start, 'countdown', start.at + 3 * 3_600_000)).toBe(0);
    });

    it('shows a second until it has fully passed', () => {
        expect(readTimer({ at: 0, seconds: 5 }, 'countdown', 999)).toBe(5);
        expect(readTimer({ at: 0, seconds: 5 }, 'countdown', 1000)).toBe(4);
    });

    it('counts a stopwatch up by elapsed time', () => {
        expect(readTimer({ at: 0, seconds: 30 }, 'stopwatch', 90_500)).toBe(120);
    });
});
