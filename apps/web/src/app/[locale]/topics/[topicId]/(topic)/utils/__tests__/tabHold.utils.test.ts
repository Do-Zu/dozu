import { describe, expect, it } from 'vitest';
import { createTabHold } from '../tabHold.utils';

const tab = () => {
    let kept = false;
    const hold = createTabHold((value) => {
        kept = value;
    });
    return { ...hold, isKept: () => kept };
};

describe('keeping a lesson tab open when the Learner moves to another one', () => {
    it('closes a tab with nothing to lose', () => {
        const { leave, isKept } = tab();
        leave();

        expect(isKept()).toBe(false);
    });

    it('keeps a tab while it holds a running generation or unsaved work', () => {
        const { hold, leave, isKept } = tab();
        hold();
        leave();

        expect(isKept()).toBe(true);
    });

    it('still keeps it when the work ends while the Learner is away, so the result is there to see', () => {
        const { hold, leave, isKept } = tab();
        const release = hold();
        leave();
        release();

        expect(isKept()).toBe(true);
    });

    it('closes it on the next move away once nothing holds it', () => {
        const { hold, leave, isKept } = tab();
        hold()();
        leave();

        expect(isKept()).toBe(false);
    });

    it('waits for every holder, and counts a release once', () => {
        const { hold, leave, isKept } = tab();
        const first = hold();
        hold();
        first();
        first();
        leave();

        expect(isKept()).toBe(true);
    });
});
