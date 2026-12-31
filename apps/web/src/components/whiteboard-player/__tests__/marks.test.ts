import { describe, expect, it } from 'vitest';
import { segmentLines } from '../marks';

describe('segmentLines', () => {
    it('keeps the text whole and marks nothing when there are no words', () => {
        expect(segmentLines(['Second response: almost no wait'], [])).toEqual([[{ text: 'Second response: almost no wait', hit: false }]]);
    });

    it('marks a phrase inside a line, whatever the case', () => {
        const out = segmentLines(['Second response: almost no wait'], ['Almost No Wait']);
        expect(out).toEqual([
            [
                { text: 'Second response: ', hit: false },
                { text: 'almost no wait', hit: true },
            ],
        ]);
    });

    it('marks a phrase that crosses two lines on both of them', () => {
        const out = segmentLines(['The body takes', 'a long time to answer'], ['takes a long']);
        expect(out[0].filter((s) => s.hit).map((s) => s.text)).toEqual(['takes']);
        expect(out[1].filter((s) => s.hit).map((s) => s.text)).toEqual(['a long']);
    });

    it('joins back to the lines', () => {
        const lines = ['one two three', 'four five'];
        const out = segmentLines(lines, ['three four']);
        expect(out.map((l) => l.map((s) => s.text).join(''))).toEqual(lines);
    });

    it('marks nothing for words that are not in the text', () => {
        const out = segmentLines(['hello world'], ['mars']);
        expect(out[0].every((s) => !s.hit)).toBe(true);
    });
});
