import { describe, expect, it, vi } from 'vitest';
import { singleFlight } from '../singleFlight';

describe('singleFlight', () => {
    it('drops a second rating while the first is being saved', async () => {
        let saved!: () => void;
        const save = vi.fn(() => new Promise<void>((resolve) => (saved = resolve)));
        const run = singleFlight();

        const first = run(save);
        await run(save);
        expect(save).toHaveBeenCalledTimes(1);

        saved();
        await first;
        void run(save);
        expect(save).toHaveBeenCalledTimes(2);
    });

    it('accepts the next rating after a failed save', async () => {
        const run = singleFlight();
        await expect(run(() => Promise.reject(new Error('offline')))).rejects.toThrow('offline');

        const save = vi.fn(async () => {});
        await run(save);
        expect(save).toHaveBeenCalledTimes(1);
    });
});
