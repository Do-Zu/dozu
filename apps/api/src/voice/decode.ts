/**
 * Greedy decoding with a guard against loops: Whisper without fallback can repeat a word or a phrase until the token
 * limit. Pure over a `step` function, so it is tested without a model. No `@/` imports.
 */

export interface DecodeOptions {
    /** The tokens the decoder starts from: start of transcript, language, task, no timestamps. */
    prompt: number[];
    eos: number;
    suppress: Set<number>;
    /** Not allowed as the first token. */
    beginSuppress: Set<number>;
    maxTokens: number;
    /** Runs the decoder on the new ids and returns the logits of the last position. */
    step: (ids: number[], cached: boolean) => Promise<ArrayLike<number>>;
    /** True once the Learner cancelled: decoding stops between two steps. */
    cancelled?: () => boolean;
}

/** The longest phrase looked for, and how often it has to come back to count as a loop. */
const MAX_PERIOD = 40;
const repeatsFor = (period: number) => (period <= 2 ? 5 : 3);

/**
 * When the end of `tokens` is one phrase over and over, the length to keep: everything up to and including its first
 * copy. `null` when there is no loop.
 */
export function loopCut(tokens: number[]): number | null {
    for (let period = 1; period <= MAX_PERIOD; period++) {
        const repeats = repeatsFor(period);
        if (tokens.length < period * repeats) return null;
        const end = tokens.length;
        let same = true;
        for (let i = 1; same && i <= period * (repeats - 1); i++) same = tokens[end - i] === tokens[end - i - period];
        if (same) {
            let start = end - period * repeats;
            while (start > 0 && tokens[start - 1] === tokens[start - 1 + period]) start--;
            return start + period;
        }
    }
    return null;
}

export async function greedyDecode(options: DecodeOptions): Promise<{ tokens: number[]; looped: boolean }> {
    const { eos, suppress, beginSuppress, maxTokens, step, cancelled } = options;
    const tokens: number[] = [];
    let input = options.prompt;
    let cached = false;
    while (tokens.length < maxTokens) {
        if (cancelled?.()) break;
        const logits = await step(input, cached);
        let next = eos;
        let best = -Infinity;
        // ids above the end token are timestamps and other marks: never part of the text
        for (let id = 0; id <= eos; id++) {
            if (suppress.has(id) || (tokens.length === 0 && (beginSuppress.has(id) || id === eos))) continue;
            if (logits[id] > best) {
                best = logits[id];
                next = id;
            }
        }
        if (next === eos) break;
        tokens.push(next);
        const cut = loopCut(tokens);
        if (cut !== null) return { tokens: tokens.slice(0, cut), looped: true };
        input = [next];
        cached = true;
    }
    return { tokens, looped: false };
}
