/** A piece of a line of text, lit by the highlighter or not. */
export interface Segment {
    text: string;
    hit: boolean;
}

/**
 * The lines of a text with the words a highlighter marks. The lines are what the layout wrapped (the text cut at spaces),
 * so they read as one text when joined with a space; a phrase is found in that text, whichever lines it crosses.
 * Words that are not in the text mark nothing.
 */
export const segmentLines = (lines: readonly string[], phrases: readonly string[]): Segment[][] => {
    const joined = lines.join(' ');
    const lower = joined.toLowerCase();
    const ranges: [number, number][] = [];
    for (const phrase of phrases) {
        const needle = phrase.trim().toLowerCase();
        if (!needle) continue;
        const at = lower.indexOf(needle);
        if (at >= 0) ranges.push([at, at + needle.length]);
    }
    let offset = 0;
    return lines.map((line) => {
        const from = offset;
        const to = from + line.length;
        offset = to + 1;
        const cuts = new Set<number>([from, to]);
        for (const [s, e] of ranges) {
            if (s > from && s < to) cuts.add(s);
            if (e > from && e < to) cuts.add(e);
        }
        const points = Array.from(cuts).sort((a, b) => a - b);
        const out: Segment[] = [];
        for (let i = 0; i + 1 < points.length; i++) {
            const [a, b] = [points[i], points[i + 1]];
            if (a === b) continue;
            out.push({ text: joined.slice(a, b), hit: ranges.some(([s, e]) => a >= s && b <= e) });
        }
        return out.length ? out : [{ text: line, hit: false }];
    });
};
