import en from '../../../../messages/en/readingVoice.json';
import vi from '../../../../messages/vi/readingVoice.json';
import { describe, expect, it } from 'vitest';

// every key that is a leaf string, as a dotted path
function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.keys(value).reduce<string[]>((all, key) => all.concat(keys((value as Record<string, unknown>)[key], prefix ? `${prefix}.${key}` : key)), []);
}

describe('the reading voice messages', () => {
    it('have the same keys in English and Vietnamese', () => {
        expect(keys(vi).sort()).toEqual(keys(en).sort());
    });

    it('have no empty text', () => {
        const empty = (value: unknown): boolean => (typeof value === 'string' ? value.trim() === '' : Object.keys(value as object).some((k) => empty((value as Record<string, unknown>)[k])));
        expect(empty(en)).toBe(false);
        expect(empty(vi)).toBe(false);
    });
});
