/**
 * Turns YouTube caption segments into sentence-like pieces to embed. A port of `clean_segments` and `merge_segments`
 * from services/embedding (youtube_pipeline.py), which did this before the Local Service embedded text itself.
 * (The Python `refine` step needed spaCy and was never enabled by the API.)
 */

import type { TextEmbedder } from '@/embedding';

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
 * Groups consecutive captions until one ends with . ? or ! and the group has at least `minLength` words, or the gap to
 * the next caption is longer than `maxGap` seconds.
 */
function groupSegments(segments: TranscriptSentence[], maxGap: number, minLength: number): TranscriptSentence[][] {
    const groups: TranscriptSentence[][] = [];
    let current: TranscriptSentence[] = [];

    segments.forEach((seg, i) => {
        const text = seg.text.trim();
        const end = Number(seg.end ?? seg.start);
        current.push(seg);

        const gap = i + 1 < segments.length ? Number(segments[i + 1].start) - end : 0;
        const terminal = /[.?!]$/.test(text);
        if ((terminal && words(current.map(s => s.text).join(' ')) >= minLength) || gap > maxGap) {
            groups.push(current);
            current = [];
        }
    });
    if (current.length > 0) groups.push(current);
    return groups;
}

/** Each group of captions (see groupSegments) as one piece. */
export function mergeSegments(segments: TranscriptSentence[], maxGap = 1.5, minLength = 5): TranscriptSentence[] {
    return groupSegments(segments, maxGap, minLength).map(group => {
        const start = Number(group[0].start);
        const last = group[group.length - 1];
        const end = Number(last.end ?? last.start);
        return { start, startMs: toMs(start), text: group.map(s => s.text.trim()).join(' ').trim(), end, endMs: toMs(end) };
    });
}

/** Caption segments to sentences, as the Python service's /youtube/segments/embedding did before embedding them. */
export function transcriptSentences(segments: CaptionSegmentInput[], maxGap = 1.5, minLength = 5): TranscriptSentence[] {
    return mergeSegments(cleanSegments(segments), maxGap, minLength);
}

/** A part of a transcript to embed, and the time (seconds) of the caption it starts in. */
export interface TranscriptPassage {
    text: string;
    start: number;
}

/**
 * The sentences above, cut into passages the embedder reads whole (#84). A passage never crosses from one sentence to
 * the next, and one that starts inside a long sentence has the time of its own first caption, not the sentence's.
 */
export async function transcriptPassages(
    segments: CaptionSegmentInput[],
    embedder: Pick<TextEmbedder, 'chunk'>,
    maxGap = 1.5,
    minLength = 5
): Promise<TranscriptPassage[]> {
    const sentences = groupSegments(cleanSegments(segments), maxGap, minLength).map(group => {
        const captions = group.map(c => ({ start: c.start, text: c.text.replace(/\s+/g, ' ').normalize('NFC') }));
        let offset = 0;
        const offsets = captions.map(c => {
            const at = offset;
            offset += c.text.length + 1;
            return at;
        });
        // one caption per line, so that a sentence too long to embed whole is cut between captions
        return { captions, offsets, text: captions.map(c => c.text).join('\n') };
    });

    const chunks = await embedder.chunk(sentences.map(s => s.text));
    return sentences.flatMap(({ captions, offsets }, i) =>
        chunks[i].map(chunk => {
            let caption = 0;
            while (caption + 1 < offsets.length && offsets[caption + 1] <= chunk.start) caption++;
            return { text: chunk.text.replace(/\n/g, ' '), start: captions[caption].start };
        })
    );
}
