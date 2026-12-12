/**
 * Cuts a text into passages the model can read whole (#84). `embed()` cuts each text at 128 tokens, so anything longer
 * is split here first, counting with the model's own tokenizer, special tokens included.
 *
 * A passage is as many whole sentences as fit. A sentence that is too long on its own is cut between lines, then
 * between words, then between characters (graphemes), so text without spaces is split too and nothing is dropped.
 *
 * Pure functions, loaded inside the embedding worker thread: no `@/` imports.
 */
import { normalizeText } from './encoding';

export interface TextChunk {
    /** The passage, trimmed, in NFC. */
    text: string;
    /** Where it starts in the NFC form of the text it was cut from (a UTF-16 index). */
    start: number;
}

/** Each splitter cuts a string into parts that join back to exactly that string. */
const splitters: Array<(text: string) => string[]> = [
    // sentences: after . ! ? … and whitespace, after CJK full stops (which need no space), and at blank lines
    text => text.split(/(?<=[.!?…]["'”’)\]]?\s+)(?!\s)|(?<=[。！？])(?![。！？”’」』）])|(?<=\n[ \t]*\n)(?!\s)/u),
    text => text.split(/(?<=\n)/),
    text => text.split(/(?<=\s)(?!\s)/),
    text => Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), s => s.segment),
    // one "character" with more combining marks than a passage holds
    text => Array.from(text),
];

/** The passages of `text`, in order. `countTokens` counts a text as the model sees it; each passage is at most `maxTokens`. */
export function chunkText(text: string, countTokens: (text: string) => number, maxTokens: number): TextChunk[] {
    const source = normalizeText(text);
    const fits = (part: string) => countTokens(part.trim()) <= maxTokens;

    /** Parts that each fit on their own, cut no finer than needed. */
    const cut = (part: string, level: number): string[] =>
        level === splitters.length || fits(part) ? [part] : splitters[level](part).flatMap(p => cut(p, level + 1));

    const parts = source.trim() ? cut(source, 0) : [];
    const chunks: TextChunk[] = [];
    let offset = 0;
    for (let first = 0; first < parts.length; ) {
        const join = (end: number) => parts.slice(first, end).join('');
        // the most parts from `first` that fit together: double the step while they fit, then halve it
        let end = first + 1;
        let step = 1;
        while (end + step <= parts.length && fits(join(end + step))) {
            end += step;
            step *= 2;
        }
        for (step = Math.floor(step / 2); step > 0; step = Math.floor(step / 2)) {
            if (end + step <= parts.length && fits(join(end + step))) end += step;
        }
        const joined = join(end);
        if (joined.trim())
            chunks.push({ text: joined.trim(), start: offset + joined.length - joined.trimStart().length });
        offset += joined.length;
        first = end;
    }
    return chunks;
}
