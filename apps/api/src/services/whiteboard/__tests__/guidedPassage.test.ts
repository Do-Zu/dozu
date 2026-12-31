/* eslint-disable no-undef */
import { unitsFromExcerpts } from '../guidedPassage';

describe('the lesson lines of a passage written as excerpts', () => {
    it('reads a video as lines with a start in seconds, with or without hours', () => {
        expect(unitsFromExcerpts('[03:10] so how does it work\n[1:02:03] later on')).toEqual([
            { start: 190, text: 'so how does it work' },
            { start: 3723, text: 'later on' },
        ]);
    });

    it('reads a PDF as lines with a page', () => {
        expect(unitsFromExcerpts('[p. 12] A contract is more.\n[p.13] Many students believe.')).toEqual([
            { page: 12, text: 'A contract is more.' },
            { page: 13, text: 'Many students believe.' },
        ]);
    });

    it('skips lines that have no label', () => {
        expect(unitsFromExcerpts('a title\n\n[00:05] text')).toEqual([{ start: 5, text: 'text' }]);
    });
});
