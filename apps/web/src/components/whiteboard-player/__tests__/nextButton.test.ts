import { describe, expect, it } from 'vitest';
import { nextButton } from '../nextButton';

/** The Next button says only "Next", so that it does not change width when a question opens; its full name is for screen readers and a tooltip. */
const words = new Map([
    ['nextShort', 'Next'],
    ['next', 'Next: {name}'],
    ['seeWhole', 'See the whole picture'],
    ['arrival.nextStep', 'Next step'],
]);
const t = (key: string, values?: { name?: string }) => (words.get(key) ?? key).replace('{name}', values?.name ?? '');

describe('the Next button', () => {
    it('says "Next", and has the name of the step as its full name', () => {
        expect(nextButton({ lastStep: false, more: false, nextName: 'Second meeting', t })).toEqual({ short: 'Next', full: 'Next: Second meeting' });
    });

    it('does not put the name of the step in the short text, however long it is', () => {
        const { short } = nextButton({ lastStep: false, more: false, nextName: 'A step with a very long name indeed', t });
        expect(short).toBe('Next');
    });

    it('at the last step there is, says "See the whole picture" in both', () => {
        expect(nextButton({ lastStep: true, more: false, nextName: undefined, t })).toEqual({ short: 'See the whole picture', full: 'See the whole picture' });
    });

    it('at the last step there is so far, while more may come, says "Next step" in both', () => {
        expect(nextButton({ lastStep: true, more: true, nextName: undefined, t })).toEqual({ short: 'Next step', full: 'Next step' });
    });

    it('with a step that is not written yet but has a name, is the short "Next" with its name', () => {
        expect(nextButton({ lastStep: true, more: true, nextName: 'Coming', t })).toEqual({ short: 'Next', full: 'Next: Coming' });
    });
});
