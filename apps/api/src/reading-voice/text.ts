/**
 * Text for the model: what is said for each word, how the text is prepared, how long text is split, and the weight of
 * each word. No `@/` imports.
 *
 * `prepareForModel` and `chunkText` are adapted from the sample code of the model (`nodejs/helper.js` of
 * https://github.com/supertone-inc/supertonic), which is under this licence:
 *
 *   MIT License
 *
 *   Copyright (c) 2025 Supertone Inc.
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy
 *   of this software and associated documentation files (the "Software"), to deal
 *   in the Software without restriction, including without limitation the rights
 *   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 *   copies of the Software, and to permit persons to whom the Software is
 *   furnished to do so, subject to the following conditions:
 *
 *   The above copyright notice and this permission notice shall be included in all
 *   copies or substantial portions of the Software.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 *   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 *   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 *   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 *   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 *   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 *   SOFTWARE.
 */
import type { Language } from './model';
import { spokenForm } from './spoken';

/** The model makes at most this many characters at once; longer text is made in pieces. */
export const MAX_CHUNK_CHARS = 300;

/** What each whitespace-separated word of the text is said as. */
export function spokenWords(text: string, language: Language): string[] {
    const all = text.match(/\S+/g) ?? [];
    return all.map((word, i) => spokenForm(word, language, { before: all[i - 1], after: all[i + 1] }));
}

/** Letters and digits the voice says for one word: the part of the sound that belongs to it. At least 1. */
export function speechWeights(text: string, language: Language): number[] {
    return spokenWords(text, language).map(spoken => Math.max(1, (spoken.match(/[\p{L}\p{N}]/gu) ?? []).length));
}

/** The same steps, in the same order, as `_preprocessText` of the official helper. */
export function prepareForModel(text: string, language: Language): string {
    // NFKD: the model reads accents as separate marks
    text = text.normalize('NFKD');

    // emojis
    text = text.replace(
        /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}]+/gu,
        ''
    );

    // dashes, quotes and marks the model has no letter for
    const replacements: Record<string, string> = {
        '\u2013': '-', '\u2011': '-', '\u2014': '-', _: ' ', '\u201C': '"', '\u201D': '"', '\u2018': "'", '\u2019': "'", '\u00B4': "'", '`': "'",
        '[': ' ', ']': ' ', '|': ' ', '/': ' ', '#': ' ', '\u2192': ' ', '\u2190': ' ',
    };
    for (const [from, to] of Object.entries(replacements)) text = text.replaceAll(from, to);
    text = text.replace(/[\u2665\u2606\u2661\u00A9\\]/g, '');
    for (const [from, to] of Object.entries({ '@': ' at ', 'e.g.,': 'for example, ', 'i.e.,': 'that is, ' })) text = text.replaceAll(from, to);

    // no space before punctuation
    for (const mark of [',', '.', '!', '?', ';', ':', "'"]) text = text.replaceAll(` ${mark}`, mark);
    while (text.includes('""')) text = text.replace('""', '"');
    while (text.includes("''")) text = text.replace("''", "'");
    text = text.replace(/\s+/g, ' ').trim();

    // a sentence that ends on a letter gets a full stop
    if (!/[.!?;:,'"')\]}\u2026\u3002\u300D\u300F\u3011\u3009\u300B\u203A\u00BB]$/.test(text)) text += '.';
    return `<${language}>${text}</${language}>`;
}

// not after an abbreviation, nor a single capital letter: "Dr. Smith", "Mr. Jones", "F. Scott"
const SENTENCE_END =
    /(?<!Mr\.|Mrs\.|Ms\.|Dr\.|Prof\.|Sr\.|Jr\.|Ph\.D\.|etc\.|e\.g\.|i\.e\.|vs\.|Inc\.|Ltd\.|Co\.|Corp\.|St\.|Ave\.|Blvd\.)(?<!\b[A-Z]\.)(?<=[.!?])\s+/;

/** Fills each piece with as many of the parts as fit, in order. */
function pack(parts: string[], max: number): string[] {
    const pieces: string[] = [];
    let current = '';
    for (const part of parts) {
        if (current && current.length + part.length + 1 <= max) current += ` ${part}`;
        else {
            if (current) pieces.push(current);
            current = part;
        }
    }
    if (current) pieces.push(current);
    return pieces;
}

/** A sentence longer than the limit: at a comma, else at a space, else in the middle of a very long word. */
function splitLong(sentence: string, max: number): string[] {
    if (sentence.length <= max) return [sentence];
    const atCommas = pack(sentence.split(/(?<=,)\s+/), max);
    return atCommas.flatMap(piece => {
        if (piece.length <= max) return [piece];
        return pack(piece.split(/\s+/), max).flatMap(part => {
            const cut: string[] = [];
            for (let at = 0; at < part.length; at += max) cut.push(part.slice(at, at + max));
            return cut;
        });
    });
}

/** Splits like `chunkText` of the helper: at sentence ends, up to `max` characters; what is still too long is cut further. */
export function chunkText(text: string, max = MAX_CHUNK_CHARS): string[] {
    const sentences = text.trim().split(SENTENCE_END).filter(s => s.trim());
    return pack(sentences.flatMap(s => splitLong(s.trim(), max)), max).map(c => c.trim());
}

export interface SpeechPlan {
    /** What the model is given, one piece at a time, each already prepared. */
    chunks: string[];
    /** One weight for each whitespace-separated word of the request text. */
    weights: number[];
}

export function planSpeech(text: string, language: Language): SpeechPlan {
    const spoken = spokenWords(text, language).join(' ');
    const chunks = chunkText(spoken)
        .map(chunk => prepareForModel(chunk, language))
        // nothing but marks is left of a piece made of emojis or symbols
        .filter(chunk => /[\p{L}\p{N}]/u.test(chunk.slice(4, -5)));
    return { chunks, weights: speechWeights(text, language) };
}
