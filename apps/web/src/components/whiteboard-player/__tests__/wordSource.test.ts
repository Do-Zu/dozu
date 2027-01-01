import { afterEach, describe, expect, it, vi } from 'vitest';
import { WORD_MS, clockAt, timerSource, type WordJob } from '../wordSource';

const job = (extra: Partial<WordJob> = {}): WordJob => ({ text: 'one two three four', words: 4, from: 0, settleMs: 1000, rate: 1, instant: false, ...extra });

describe('the clock of words', () => {
    it('shows a word every WORD_MS and finishes after the settling time', () => {
        expect(clockAt(job(), 0)).toEqual({ shown: 0, finished: false });
        expect(clockAt(job(), WORD_MS * 2 + 5)).toEqual({ shown: 2, finished: false });
        expect(clockAt(job(), WORD_MS * 4 + 500)).toEqual({ shown: 4, finished: false });
        expect(clockAt(job(), WORD_MS * 4 + 1000).finished).toBe(true);
        expect(clockAt(job(), WORD_MS * 4 + 999).finished).toBe(false);
    });

    it('goes faster and slower with the speed, for the words and for the settling time', () => {
        expect(clockAt(job({ rate: 1.5 }), WORD_MS).shown).toBe(1);
        expect(clockAt(job({ rate: 1.5 }), WORD_MS * 0.67).shown).toBe(1);
        expect(clockAt(job({ rate: 0.75 }), WORD_MS * 1.2).shown).toBe(0);
        expect(clockAt(job({ rate: 2 }), (WORD_MS * 4 + 1000) / 2).finished).toBe(true);
        expect(clockAt(job({ rate: 0.75 }), (WORD_MS * 4 + 1000) / 0.75 - 1).finished).toBe(false);
    });

    it('goes on from the words already shown after a pause', () => {
        expect(clockAt(job({ from: 3 }), 0).shown).toBe(3);
        expect(clockAt(job({ from: 3 }), WORD_MS).shown).toBe(4);
        expect(clockAt(job({ from: 3 }), WORD_MS + 1000).finished).toBe(true);
    });

    it('shows whole sentences at once when motion is reduced, and still leaves time to read them', () => {
        const instant = job({ instant: true });
        expect(clockAt(instant, 0).shown).toBe(4);
        expect(clockAt(instant, 0).finished).toBe(false);
        expect(clockAt(instant, WORD_MS * 4 * 0.75 + 1000).finished).toBe(true);
    });

    it('handles a sentence without words and a nonsense rate', () => {
        expect(clockAt(job({ words: 0 }), 0)).toEqual({ shown: 0, finished: false });
        expect(clockAt(job({ words: 0 }), 1000).finished).toBe(true);
        expect(clockAt(job({ rate: 0 }), WORD_MS).shown).toBe(1);
    });
});

describe('the timer source', () => {
    afterEach(() => vi.useRealTimers());

    it('reports each word once, then the end, and nothing after stop', () => {
        vi.useFakeTimers();
        const shown: number[] = [];
        const finished = vi.fn();
        const running = timerSource.start(job({ words: 3, settleMs: 400 }), { onWords: (n) => shown.push(n), onFinish: finished });
        expect(shown).toEqual([0]);
        vi.advanceTimersByTime(WORD_MS * 3 + 300);
        expect(shown).toEqual([0, 1, 2, 3]);
        expect(finished).not.toHaveBeenCalled();
        vi.advanceTimersByTime(200);
        expect(finished).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(5000);
        expect(finished).toHaveBeenCalledTimes(1);
        running.stop();

        const again: number[] = [];
        const stopped = timerSource.start(job(), { onWords: (n) => again.push(n), onFinish: vi.fn() });
        vi.advanceTimersByTime(WORD_MS + 50);
        stopped.stop();
        vi.advanceTimersByTime(5000);
        expect(again).toEqual([0, 1]);
    });
});
