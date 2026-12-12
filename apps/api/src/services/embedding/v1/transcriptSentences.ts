/**
 * Turns YouTube caption segments into sentence-like pieces to embed. A port of `clean_segments` and `merge_segments`
 * from services/embedding (youtube_pipeline.py), which did this before the Local Service embedded text itself.
 * (The Python `refine` step needed spaCy and was never enabled by the API.)
 */

export interface CaptionSegmentInput {
    text?: string | null;
    start?: number | null;
    startSecond?: number | null;
    startMs?: number | null;
}

export interface TranscriptSentence {
    text: string;
    start: number;
    startMs: number;
    end: number;
    endMs: number;
}

/** Spoken words per second assumed for a caption's end time; any end or duration given is ignored. */
const MS_PER_WORD = 400;

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Python's round(): halves go to the even neighbour. */
function roundHalfEven(x: number): number {
    const r = Math.round(x);
    return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}
const toMs = (seconds: number) => roundHalfEven(seconds * 1000);

/** Drops empty captions and gives each a start (seconds) and an end estimated from its word count. */
export function cleanSegments(segments: CaptionSegmentInput[]): TranscriptSentence[] {
    const out: TranscriptSentence[] = [];
    for (const seg of segments) {
        const text = (seg?.text ?? '').trim();
        if (!text) continue;
        let startValue = seg.start ?? seg.startSecond ?? null;
        if (startValue === null && seg.startMs !== null && seg.startMs !== undefined) startValue = Number(seg.startMs) / 1000;
        const start = Number(startValue || 0);
        const end = start + (words(text) * MS_PER_WORD) / 1000;
        out.push({ text, start, startMs: toMs(start), end, endMs: toMs(end) });
    }
    return out;
}

/**
 * Joins consecutive captions until one ends with . ? or ! and the piece has at least `minLength` words, or the gap to
 * the next caption is longer than `maxGap` seconds.
 */
export function mergeSegments(segments: TranscriptSentence[], maxGap = 1.5, minLength = 5): TranscriptSentence[] {
    const merged: TranscriptSentence[] = [];
    let current: string[] = [];
    let currentStart = 0;
    let currentEnd = 0;
    const flush = () => {
        if (current.length === 0) return;
        merged.push({ start: currentStart, startMs: toMs(currentStart), text: current.join(' ').trim(), end: currentEnd, endMs: toMs(currentEnd) });
    };

    segments.forEach((seg, i) => {
        const text = seg.text.trim();
        const start = Number(seg.start);
        const end = Number(seg.end ?? start);
        if (current.length === 0) currentStart = start;
        current.push(text);
        currentEnd = end;

        const gap = i + 1 < segments.length ? Number(segments[i + 1].start) - end : 0;
        const terminal = /[.?!]$/.test(text);
        if ((terminal && words(current.join(' ')) >= minLength) || gap > maxGap) {
            flush();
            current = [];
        }
    });
    flush();
    return merged;
}

/** Caption segments to sentences, as the Python service's /youtube/segments/embedding did before embedding them. */
export function transcriptSentences(segments: CaptionSegmentInput[], maxGap = 1.5, minLength = 5): TranscriptSentence[] {
    return mergeSegments(cleanSegments(segments), maxGap, minLength);
}
