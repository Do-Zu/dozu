/**
 * Where the word positions come from. The engine does not care: a source tells it how many words are shown and when the
 * sentence is over. A timer does that here; a voice does it from its own word positions by implementing the same
 * `WordSource` (`voiceSource.ts`: the words lead, and this timer drives them when muted or when the voice lets the sentence down).
 */

export interface WordJob {
    /** The sentence as it is said. A voice reads it; the timer only counts its words. */
    text: string;
    /** How many words the sentence has (as `wordsOf` splits it). */
    words: number;
    /** How many are already shown (a sentence resumed after a pause). */
    from: number;
    /** Time after the last word for the board to finish, at normal speed. */
    settleMs: number;
    /** 0.75 to 1.5. */
    rate: number;
    /** All the words appear at once (reduced motion); the sentence still stays long enough to be read. */
    instant: boolean;
}

export interface WordListener {
    onWords(shown: number): void;
    onFinish(): void;
    /** A voice could not read the sentence, so the timer went on in its place (the sentence has to be shown to whoever listened for it). */
    onFallback?(): void;
}

export interface WordSource {
    start(job: WordJob, listener: WordListener): { stop(): void };
}

/** One word at normal speed: about 3 words a second, a comfortable pace to read along with. */
export const WORD_MS = 330;

/** What the clock says `elapsed` ms after the start of a job. */
export const clockAt = (job: WordJob, elapsed: number): { shown: number; finished: boolean } => {
    const rate = job.rate > 0 ? job.rate : 1;
    const wordMs = WORD_MS / rate;
    const remaining = Math.max(0, job.words - job.from);
    if (job.instant) {
        // whole sentences at once: the time to read them replaces the time to say them
        const read = (remaining * WORD_MS * 0.75) / rate;
        return { shown: job.words, finished: elapsed >= read + job.settleMs / rate };
    }
    const shown = Math.min(job.words, job.from + Math.floor(elapsed / wordMs));
    return { shown, finished: elapsed >= remaining * wordMs + job.settleMs / rate };
};

const TICK_MS = 40;

export const timerSource: WordSource = {
    start(job, listener) {
        const begun = performance.now();
        let last = -1;
        const timer = setInterval(() => {
            const { shown, finished } = clockAt(job, performance.now() - begun);
            if (shown !== last) {
                last = shown;
                listener.onWords(shown);
            }
            if (finished) {
                clearInterval(timer);
                listener.onFinish();
            }
        }, TICK_MS);
        // the first word needs no wait
        last = job.instant ? job.words : job.from;
        listener.onWords(last);
        return { stop: () => clearInterval(timer) };
    },
};
