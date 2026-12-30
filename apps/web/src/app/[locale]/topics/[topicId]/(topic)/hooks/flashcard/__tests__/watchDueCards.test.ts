import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchDueCards } from '../watchDueCards';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('watchDueCards', () => {
    it('asks again until a later card has become due', async () => {
        const fetchDue = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValue(['hola']);
        const onDue = vi.fn();
        const stop = watchDueCards(fetchDue, onDue, 1000);

        await vi.advanceTimersByTimeAsync(1000);
        expect(onDue).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1000);
        expect(onDue).toHaveBeenCalledWith(['hola']);
        stop();
    });

    it('tries again after a failed request', async () => {
        const fetchDue = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(['hola']);
        const onDue = vi.fn();
        const stop = watchDueCards(fetchDue, onDue, 1000);

        await vi.advanceTimersByTimeAsync(1000);
        expect(onDue).toHaveBeenCalledWith(['hola']);
        stop();
    });

    it('does nothing once stopped, even for a request already under way', async () => {
        let answer!: (cards: string[]) => void;
        const fetchDue = vi.fn(() => new Promise<string[]>((resolve) => (answer = resolve)));
        const onDue = vi.fn();
        const stop = watchDueCards(fetchDue, onDue, 1000);

        stop();
        answer(['hola']);
        await vi.advanceTimersByTimeAsync(5000);

        expect(onDue).not.toHaveBeenCalled();
        expect(fetchDue).toHaveBeenCalledTimes(1);
    });
});
