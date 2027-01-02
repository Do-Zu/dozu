import { describe, expect, it } from 'vitest';
import { pauseAfter, wordStartTimes, wordsStartedBy } from '../wordTimes';

describe('when the words of a sentence start', () => {
    it('starts the first word at once and shares the time by what was spoken for each word', () => {
        const starts = wordStartTimes(['aa', 'bbbb', 'cc'], [2, 4, 2], 7.7);
        expect(starts[0]).toBe(0);
        // the costs are 3.5, 5.5 and 3.5: the second word starts after 3.5 of 12.5 parts
        expect(starts[1]).toBeCloseTo((3.5 / 12.5) * 7.7, 6);
        expect(starts[2]).toBeCloseTo((9 / 12.5) * 7.7, 6);
    });

    it('gives a number that was spelled out the time of what was said, not of its digits', () => {
        // "2024" is 33 letters in Vietnamese
        const starts = wordStartTimes(['Năm', '2024', 'nóng'], [3, 33, 4], 5);
        expect(starts[2] - starts[1]).toBeGreaterThan(5 * 0.6);
    });

    it('waits after a comma or a stop inside the sentence, and not after the end of it', () => {
        expect(pauseAfter('so,')).toBeGreaterThan(0);
        expect(pauseAfter('so.')).toBeGreaterThan(pauseAfter('so,'));
        expect(pauseAfter('so)')).toBe(0);
        expect(pauseAfter('"so,"')).toBeGreaterThan(0);
        expect(pauseAfter('so')).toBe(0);
        const plain = wordStartTimes(['a', 'b', 'c'], [1, 1, 1], 3);
        const comma = wordStartTimes(['a,', 'b', 'c'], [1, 1, 1], 3);
        expect(comma[1]).toBeGreaterThan(plain[1]);
        // the last word's own mark adds nothing: its end is the end of the sound
        expect(wordStartTimes(['a', 'b.'], [1, 1], 2)).toEqual(wordStartTimes(['a', 'b'], [1, 1], 2));
    });

    it('takes the letters of the words when the weights are missing or do not fit', () => {
        expect(wordStartTimes(['ab', 'cdef'], [], 6)).toEqual(wordStartTimes(['ab', 'cdef'], [2, 4], 6));
        expect(wordStartTimes(['ab', 'cdef'], [9], 6)).toEqual(wordStartTimes(['ab', 'cdef'], [2, 4], 6));
        expect(wordStartTimes(['—', 'x'], [], 2)[1]).toBeGreaterThan(0);
    });

    it('has no word for no words, and never goes backwards', () => {
        expect(wordStartTimes([], [], 3)).toEqual([]);
        const starts = wordStartTimes('one two, three four. five'.split(' '), [], 4);
        expect([...starts].sort((a, b) => a - b)).toEqual(starts);
        expect(wordStartTimes(['a'], [1], -1)).toEqual([0]);
    });

    it('counts the words that have started at a time', () => {
        const starts = [0, 1, 2.5];
        expect([-1, 0, 0.9, 1, 2.4, 2.5, 10].map((t) => wordsStartedBy(starts, t))).toEqual([0, 1, 1, 2, 2, 3, 3]);
    });
});
