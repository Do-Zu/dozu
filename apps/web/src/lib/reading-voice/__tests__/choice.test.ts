import { describe, expect, it, vi } from 'vitest';
import { CHOICE_KEY, readChoice, voiceChoice, writeChoice } from '../choice';

describe('the voice the Learner chose', () => {
    it('is kept as it was written, and Female 1 when there is nothing or something else', () => {
        const items: Record<string, string> = {};
        const store = { getItem: (k: string) => items[k] ?? null, setItem: (k: string, v: string) => void (items[k] = v) };
        expect(readChoice(store)).toBe('F1');
        writeChoice(store, 'M2');
        expect(items[CHOICE_KEY]).toBe('M2');
        expect(readChoice(store)).toBe('M2');
        items[CHOICE_KEY] = 'X9';
        expect(readChoice(store)).toBe('F1');
    });

    it('only means it is not kept when the storage is blocked', () => {
        const blocked = {
            getItem: () => {
                throw new Error('blocked');
            },
            setItem: () => {
                throw new Error('blocked');
            },
        };
        expect(readChoice(blocked)).toBe('F1');
        expect(() => writeChoice(blocked, 'F2')).not.toThrow();
        expect(readChoice(undefined)).toBe('F1');
    });

    it('changes for every screen of the page at once, even with no storage', () => {
        voiceChoice.reset();
        const seen = vi.fn();
        const stop = voiceChoice.subscribe(seen);
        expect(voiceChoice.get()).toBe('F1');
        voiceChoice.set('M1');
        expect(voiceChoice.get()).toBe('M1');
        expect(seen).toHaveBeenCalledTimes(1);
        stop();
        voiceChoice.set('F2');
        expect(seen).toHaveBeenCalledTimes(1);
        voiceChoice.reset();
    });
});
