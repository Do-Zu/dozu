import { describe, expect, it } from 'vitest';

import { readSidebarOpen, saveSidebarOpen } from '../sidebarState';

const storageWith = (...entries: [string, string][]) => {
    const values = new Map(entries);
    return {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => void values.set(key, value),
    };
};

const blockedStorage = {
    getItem: (): string | null => {
        throw new Error('SecurityError');
    },
    setItem: (): void => {
        throw new Error('QuotaExceededError');
    },
};

describe("the Learner's sidebar choice", () => {
    it('is open before any choice was made', () => {
        expect(readSidebarOpen(storageWith())).toBe(true);
    });

    it('is remembered after closing and after opening again', () => {
        const storage = storageWith();

        saveSidebarOpen(false, storage);
        expect(readSidebarOpen(storage)).toBe(false);

        saveSidebarOpen(true, storage);
        expect(readSidebarOpen(storage)).toBe(true);
    });

    it('is open when the stored value makes no sense', () => {
        expect(readSidebarOpen(storageWith(['dozu.sidebar.open', 'maybe']))).toBe(true);
    });

    it('is open, and saving does nothing, when storage cannot be used', () => {
        expect(readSidebarOpen(blockedStorage)).toBe(true);
        expect(() => saveSidebarOpen(false, blockedStorage)).not.toThrow();
    });
});
