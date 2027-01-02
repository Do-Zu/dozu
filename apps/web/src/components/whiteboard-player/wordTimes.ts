/**
 * When each word of a sentence starts in the sound that was made for it. The model does not say: the length of the sound
 * is known, so each word gets a share of it by how much was spoken for it, and a pause follows a comma or a stop. The
 * captions keep the words as they were written, so a number that was spelled out takes the time of what was said.
 */

/** A word takes a little more than its letters: the start and the end of it. Counted in spoken letters. */
const WORD_COST = 1.5;
/** A pause after a mark inside the sentence, in spoken letters (about 0.06 s each at normal speed). */
const PAUSES: [RegExp, number][] = [
    [/[.!?…]["'”’)\]]*$/u, 5],
    [/[,;:]["'”’)\]]*$/u, 4],
    [/[—–-]$/u, 2],
];

/** The pause that follows a word, for the mark at its end. */
export const pauseAfter = (word: string): number => PAUSES.find(([mark]) => mark.test(word))?.[1] ?? 0;

/**
 * The time in seconds at which each word starts, from the words, the letters spoken for each of them and the length of the
 * sound. Nothing is said before the first word and after the last (the sound is cut there), so the first starts at 0 and the
 * last one's end is the end of the sound. A `weights` list of the wrong length is no use: the letters of the words are taken.
 */
export function wordStartTimes(words: readonly string[], weights: readonly number[], seconds: number): number[] {
    if (words.length === 0) return [];
    const spoken = words.map((w, i) => (weights.length === words.length && weights[i] > 0 ? weights[i] : Math.max(1, Array.from(w.replace(/[^\p{L}\p{N}]/gu, '')).length)));
    const costs = words.map((w, i) => spoken[i] + WORD_COST + (i < words.length - 1 ? pauseAfter(w) : 0));
    const total = costs.reduce((sum, c) => sum + c, 0);
    let at = 0;
    return costs.map((cost) => {
        const start = (at / total) * Math.max(0, seconds);
        at += cost;
        return start;
    });
}

/** How many words have started by `time` seconds into the sound. */
export const wordsStartedBy = (starts: readonly number[], time: number): number => {
    let n = 0;
    while (n < starts.length && starts[n] <= time) n++;
    return n;
};
