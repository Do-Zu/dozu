import { describe, expect, it } from 'vitest';
import { fitTabs, TabFit } from '../fitTabs.utils';

/** A bar `room` wide whose tabs need a different width for each way of showing them. */
function barOf(room: number, needs: Record<TabFit, number>) {
    const dataset: Record<string, string | undefined> = {};
    return {
        dataset,
        clientWidth: room,
        get scrollWidth() {
            return Math.max(room, needs[dataset.fit as TabFit]);
        },
    };
}

const needs = { full: 540, names: 420, active: 280, icons: 190 };

describe('fitTabs', () => {
    it.each([
        [600, 'full'],
        [540, 'full'],
        [539, 'names'],
        [300, 'active'],
        [200, 'icons'],
    ])('in %ipx shows %s', (room, expected) => {
        const bar = barOf(room, needs);

        expect(fitTabs(bar)).toBe(expected);
        expect(bar.dataset.fit).toBe(expected);
    });

    it('keeps icons alone when even they do not fit', () => {
        const bar = barOf(100, needs);

        expect(fitTabs(bar)).toBe('icons');
        expect(bar.dataset.fit).toBe('icons');
    });
});
