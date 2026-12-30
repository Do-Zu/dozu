import { describe, expect, it } from 'vitest';
import { lineTimesOfRange } from '../transcriptSelection.utils';

/**
 * A transcript as one string, with each line's words at a place in it. The range has only what is used of a DOM range,
 * with offsets into that string for its two ends.
 */
const page = 'first line second line third line';
const spans = [
    { time: '730', start: 0, end: 10 },
    { time: '744', start: 11, end: 22 },
    { time: '769', start: 23, end: 33 },
];

const rows = spans.map(({ time, start, end }) => ({
    getAttribute: () => time,
    querySelector: () => ({ start, end }),
}));
const root = { querySelectorAll: () => rows } as unknown as ParentNode;

function range(startOffset: number, endOffset: number): Range {
    const made = {
        START_TO_START: 0,
        END_TO_END: 2,
        startContainer: null,
        endContainer: null,
        startOffset,
        endOffset,
        intersectsNode: (line: { start: number; end: number }) => made.startOffset <= line.end && made.endOffset >= line.start,
        cloneRange: () => range(made.startOffset, made.endOffset),
        selectNodeContents(line: { start: number; end: number }) {
            made.startOffset = line.start;
            made.endOffset = line.end;
        },
        compareBoundaryPoints: (how: number, other: { startOffset: number; endOffset: number }) =>
            how === 0 ? made.startOffset - other.startOffset : made.endOffset - other.endOffset,
        setStart: (_: unknown, offset: number) => void (made.startOffset = offset),
        setEnd: (_: unknown, offset: number) => void (made.endOffset = offset),
        toString: () => page.slice(made.startOffset, made.endOffset),
    };
    return made as unknown as Range;
}

describe('the transcript lines of a selection', () => {
    it('are the lines it has words in, wherever the drag ended', () => {
        expect(lineTimesOfRange(root, range(15, 27))).toEqual({ from: 744, to: 769 });
        // past the last line, outside every line
        expect(lineTimesOfRange(root, range(11, 500))).toEqual({ from: 744, to: 769 });
    });

    it('leave out a line the selection only touches the edge of', () => {
        expect(lineTimesOfRange(root, range(0, 11))).toEqual({ from: 730, to: 730 });
        expect(lineTimesOfRange(root, range(10, 22))).toEqual({ from: 744, to: 744 });
    });

    it('are none for a selection with no words in a line', () => {
        expect(lineTimesOfRange(root, range(500, 600))).toEqual({ from: null, to: null });
    });
});
