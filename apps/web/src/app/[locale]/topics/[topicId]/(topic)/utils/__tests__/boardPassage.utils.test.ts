import { describe, expect, it } from 'vitest';
import {
    MAX_PASSAGE_WORDS,
    canEndLater,
    canStartEarlier,
    endLater,
    lineAtClock,
    passageLabel,
    passageWords,
    pdfPassage,
    pdfSelectionPassage,
    rangeFromSelection,
    rangeOfPassage,
    storedVideoLabel,
    startEarlier,
    startingRange,
    videoPassage,
    type TranscriptLine,
} from '../boardPassage.utils';

/** One line every 15 seconds from 0:00, three words each. */
const lines = (count: number, words = 3): TranscriptLine[] =>
    Array.from({ length: count }, (_, i) => ({
        startTime: i * 15,
        endTime: i * 15 + 15,
        text: Array.from({ length: words }, (_, w) => `l${i}w${w}`).join(' '),
    }));

describe('the starting passage of a video (F2)', () => {
    it('is the 60 seconds before the current time, widened to whole lines', () => {
        // now 13:15 = 795 s: the lines from the one that holds 735 s to the one that holds 795 s
        const all = lines(60);

        expect(startingRange(all, 795)).toEqual({ first: 49, last: 53 });
        expect(passageLabel(all, { first: 49, last: 53 })).toBe('12:15 to 13:30');
    });

    it('starts at the line that holds the second a minute ago, not after it', () => {
        const all = lines(10);

        // 100 s: 40 s is inside the line that starts at 30 s
        expect(startingRange(all, 100)).toEqual({ first: 2, last: 6 });
    });

    it('starts at the first line when the learner is in the first minute, and ends at the last line past the end', () => {
        const all = lines(10);

        expect(startingRange(all, 20)).toEqual({ first: 0, last: 1 });
        expect(startingRange(all, 0)).toEqual({ first: 0, last: 0 });
        expect(startingRange(all, 99999)).toEqual({ first: 9, last: 9 });
        expect(startingRange(all, 150)).toEqual({ first: 6, last: 9 });
    });

    it('is nothing for a video without lines, and survives a time that is not a number', () => {
        expect(startingRange([], 10)).toBeNull();
        expect(startingRange(lines(3), Number.NaN)).toEqual({ first: 0, last: 0 });
    });
});

describe('moving the passage', () => {
    const all = lines(20);

    it('adds one line at the start, or one at the end, and no more than the lesson has', () => {
        expect(startEarlier(all, { first: 5, last: 8 })).toEqual({ first: 4, last: 8 });
        expect(endLater(all, { first: 5, last: 8 })).toEqual({ first: 5, last: 9 });
        expect(startEarlier(all, { first: 0, last: 3 })).toEqual({ first: 0, last: 3 });
        expect(endLater(all, { first: 5, last: 19 })).toEqual({ first: 5, last: 19 });
        expect(canStartEarlier(all, { first: 0, last: 3 })).toBe(false);
        expect(canEndLater(all, { first: 5, last: 19 })).toBe(false);
    });

    it('stops at 1,000 words instead of cutting the passage (F4)', () => {
        const wordy = lines(400, 5);
        const range = { first: 0, last: 198 }; // 199 lines, 995 words

        expect(passageWords(wordy, range)).toBe(995);
        expect(canEndLater(wordy, range)).toBe(true);
        expect(endLater(wordy, range)).toEqual({ first: 0, last: 199 });
        expect(passageWords(wordy, { first: 0, last: 199 })).toBe(MAX_PASSAGE_WORDS);
        expect(canEndLater(wordy, { first: 0, last: 199 })).toBe(false);
        expect(endLater(wordy, { first: 0, last: 199 })).toEqual({ first: 0, last: 199 });
        expect(canStartEarlier(wordy, { first: 1, last: 200 })).toBe(false);
    });

    it('may start over the limit when the lines of one minute are long: the learner narrows it, nothing is cut', () => {
        const dense = lines(10, 400);

        expect(passageWords(dense, startingRange(dense, 100)!)).toBeGreaterThan(MAX_PASSAGE_WORDS);
    });
});

describe('a passage chosen by selecting text in the transcript', () => {
    it('covers the lines from the one the selection starts in to the one it ends in, in either order', () => {
        const all = lines(10);

        expect(rangeFromSelection(all, 31, 62)).toEqual({ first: 2, last: 4 });
        expect(rangeFromSelection(all, 62, 31)).toEqual({ first: 2, last: 4 });
        expect(rangeFromSelection(all, 45, 45)).toEqual({ first: 3, last: 3 });
    });

    it('is nothing when the selection is not in the transcript', () => {
        expect(rangeFromSelection(lines(3), null, null)).toBeNull();
        expect(rangeFromSelection([], 5, 6)).toBeNull();
    });
});

describe('what the page sends', () => {
    it('sends the seconds of the first and the last line of a video', () => {
        expect(videoPassage(lines(10), { first: 2, last: 4 })).toEqual({ kind: 'video', start: 30, end: 60 });
    });

    it('sends the page and the selected text of a PDF, or the page alone', () => {
        expect(pdfPassage(14, '  The driver asks\n a cluster manager. ')).toEqual({
            kind: 'pdf',
            page: 14,
            text: 'The driver asks a cluster manager.',
        });
        expect(pdfPassage(14, '')).toEqual({ kind: 'pdf', page: 14 });
        expect(pdfPassage(14, undefined)).toEqual({ kind: 'pdf', page: 14 });
    });

    describe('a selection in a PDF', () => {
        it('belongs to the page it starts on, not the page the viewer counts as current', () => {
            const picked = pdfSelectionPassage(
                [{ page: 2, text: 'Chapter 2. The driver and the cluster manager.' }],
                1,
            );
            expect(picked.passage).toEqual({
                kind: 'pdf',
                page: 2,
                text: 'Chapter 2. The driver and the cluster manager.',
            });
            expect(picked.firstPage).toBe(2);
            expect(picked.lastPage).toBe(2);
        });

        it('keeps what runs onto the next page with that page, so its quotes are found there', () => {
            const picked = pdfSelectionPassage(
                [
                    { page: 2, text: 'The driver asks the cluster' },
                    { page: 3, text: 'manager for resources.' },
                ],
                1,
            );
            expect(picked.passage).toEqual({
                kind: 'pdf',
                page: 2,
                text: 'The driver asks the cluster',
                continued: [{ page: 3, text: 'manager for resources.' }],
            });
            expect(picked.lastPage).toBe(3);
            expect(picked.words).toBe(8);
        });

        it('falls back to the viewer page when the pages of the selection are not known', () => {
            expect(pdfSelectionPassage([], 4, '  some selected words ').passage).toEqual({
                kind: 'pdf',
                page: 4,
                text: 'some selected words',
            });
        });

        it('drops a piece with no words, and puts the first page with words first', () => {
            const picked = pdfSelectionPassage(
                [
                    { page: 2, text: '  ' },
                    { page: 3, text: 'only here' },
                ],
                1,
            );
            expect(picked.passage).toEqual({ kind: 'pdf', page: 3, text: 'only here' });
        });
    });
});

describe('marking a stored passage in the transcript', () => {
    it('finds the lines a video passage was made from', () => {
        const all = lines(10);

        expect(rangeOfPassage(all, videoPassage(all, { first: 2, last: 4 }))).toEqual({ first: 2, last: 4 });
    });

    it('marks nothing for a PDF, for a passage whose lines are gone, or for no lines', () => {
        expect(rangeOfPassage(lines(10), { kind: 'pdf', page: 3 })).toBeNull();
        expect(rangeOfPassage(lines(10), { kind: 'video', start: 7, end: 9 })).toBeNull();
        expect(rangeOfPassage([], { kind: 'video', start: 0, end: 0 })).toBeNull();
    });
});

describe('the label of a stored passage', () => {
    it('is the label of its lines, and falls back to its two times when the lines are not at hand', () => {
        const all = lines(10);

        expect(storedVideoLabel(all, { kind: 'video', start: 30, end: 60 })).toBe('00:30 to 01:15');
        expect(storedVideoLabel([], { kind: 'video', start: 730, end: 795 })).toBe('12:10 to 13:15');
    });

    it('joins its two times with the words of the screen, not a fixed English "to"', () => {
        const all = lines(10);
        const vi = (from: string, to: string) => `${from} đến ${to}`;

        expect(passageLabel(all, { first: 2, last: 3 }, vi)).toBe('00:30 đến 01:00');
        expect(storedVideoLabel(all, { kind: 'video', start: 30, end: 60 }, vi)).toBe('00:30 đến 01:15');
        expect(storedVideoLabel([], { kind: 'video', start: 730, end: 795 }, vi)).toBe('12:10 đến 13:15');
    });
});

describe('the line of the lesson a sentence of an explanation comes from', () => {
    it('is the line that starts at the time the sentence names, as the transcript writes it', () => {
        const all = lines(10);
        expect(lineAtClock(all, '00:45')).toEqual({ first: 3, last: 3 });
        expect(lineAtClock(all, '00:00')).toEqual({ first: 0, last: 0 });
    });

    it('writes an hour as the transcript does', () => {
        const long: TranscriptLine[] = [{ startTime: 3725, endTime: 3740, text: 'late' }];
        expect(lineAtClock(long, '1:02:05')).toEqual({ first: 0, last: 0 });
    });

    it('compares seconds, so a time written with or without its leading zero, or in brackets, is the same line', () => {
        const all = lines(10);
        expect(lineAtClock(all, '0:45')).toEqual({ first: 3, last: 3 });
        expect(lineAtClock(all, '[00:45]')).toEqual({ first: 3, last: 3 });
        expect(lineAtClock(all, '0:00')).toEqual({ first: 0, last: 0 });
        const long: TranscriptLine[] = [{ startTime: 3723, endTime: 3740, text: 'late' }];
        expect(lineAtClock(long, '1:02:03')).toEqual({ first: 0, last: 0 });
        expect(lineAtClock(long, '[1:02:03]')).toEqual({ first: 0, last: 0 });
        expect(lineAtClock(long, '01:02:03')).toEqual({ first: 0, last: 0 });
        expect(lineAtClock(long, '62:03')).toEqual({ first: 0, last: 0 });
    });

    it('is a line whose start has a fraction of a second, as the transcript shows that line', () => {
        expect(lineAtClock([{ startTime: 303.4, endTime: 310, text: 'x' }], '5:03')).toEqual({ first: 0, last: 0 });
    });

    it('is nothing when no line starts then, for a page of a PDF, and for no time at all', () => {
        const all = lines(10);
        expect(lineAtClock(all, '00:46')).toBeNull();
        expect(lineAtClock(all, 'p. 4')).toBeNull();
        expect(lineAtClock(all, '')).toBeNull();
        expect(lineAtClock([], '00:15')).toBeNull();
    });
});
