/**
 * The words of lesson text. Chinese and Japanese put no space between words, so cutting at spaces sees a whole page as
 * one word. Runs in those scripts are cut by `Intl.Segmenter`; everything else is still cut at spaces.
 */

const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });

/** A run without spaces cut into words; punctuation stays on the word before it (after it, at the start). */
function splitRun(run: string): string[] {
    const words: string[] = [];
    let lead = '';
    for (const { segment, isWordLike } of segmenter.segment(run)) {
        if (isWordLike) {
            words.push(lead + segment);
            lead = '';
        } else if (words.length > 0) words[words.length - 1] += segment;
        else lead += segment;
    }
    return words.length > 0 ? words : [run];
}

/** `text` cut into words that join back into it, with its spaces single. */
export function wordPieces(text: string): string[] {
    const tokens = text.split(/\s+/).filter(Boolean);
    return tokens.flatMap((token, i) => {
        const words = UNSPACED.test(token) ? splitRun(token) : [token];
        if (i < tokens.length - 1) words[words.length - 1] += ' ';
        return words;
    });
}

export const wordCount = (text: string): number => wordPieces(text).length;

/** The words of a text as a keyword search matches them: lower case, without punctuation or single letters. */
export function searchTerms(text: string): string[] {
    const runs =
        text
            .normalize('NFC')
            .toLowerCase()
            .match(/[\p{L}\p{N}]+/gu) ?? [];
    return (
        runs
            .flatMap(run => (UNSPACED.test(run) ? splitRun(run) : [run]))
            // a single Chinese character is often a whole word
            .filter(term => term.length > 1 || /\p{Script=Han}/u.test(term))
    );
}
