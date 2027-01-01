import { describe, expect, it } from 'vitest';
import { createAutosaver, SaveStatus } from '../autosave';

const setup = () => {
    const calls: { value: number; resolve: () => void; reject: () => void }[] = [];
    const statuses: SaveStatus[] = [];
    const saver = createAutosaver<number>(
        (value) =>
            new Promise<void>((resolve, reject) => calls.push({ value, resolve, reject: () => reject(new Error()) })),
        (status) => statuses.push(status),
    );
    return { saver, calls, statuses };
};
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('autosaver', () => {
    it('sends one request at a time and skips superseded values', async () => {
        const { saver, calls, statuses } = setup();
        saver.push(1);
        saver.push(2);
        saver.push(3);
        expect(calls.map((c) => c.value)).toEqual([1]);

        calls[0].resolve();
        await settle();
        expect(calls.map((c) => c.value)).toEqual([1, 3]);

        calls[1].resolve();
        await settle();
        expect(statuses).toEqual(['saving', 'saved']);
    });

    it('keeps a failed value for retry', async () => {
        const { saver, calls, statuses } = setup();
        saver.push(1);
        calls[0].reject();
        await settle();
        expect(statuses.at(-1)).toBe('error');

        saver.retry();
        expect(calls[1].value).toBe(1);
        calls[1].resolve();
        await settle();
        expect(statuses.at(-1)).toBe('saved');
    });

    it('moves on to a newer value when an older one fails', async () => {
        const { saver, calls, statuses } = setup();
        saver.push(1);
        saver.push(2);
        calls[0].reject();
        await settle();
        expect(calls[1].value).toBe(2);
        calls[1].resolve();
        await settle();
        expect(statuses).toEqual(['saving', 'saved']);
    });
});
