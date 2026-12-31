import { timerSource, type WordJob, type WordListener, type WordSource } from './wordSource';
import type { VoiceInfo } from './voice';

/**
 * The words by a voice: the voice's own word positions say how many words are shown, so the captions and the moves
 * follow what is heard. The voice is one installed in Windows (`voice.ts`); nothing is sent anywhere. Whenever the voice
 * lets a sentence down (it does not start, fails, goes quiet or never ends), the timer goes on from the same word, so a
 * sentence is never stuck and never stops halfway.
 */

/** What of an utterance (`SpeechSynthesisUtterance`) is used. */
export interface Utterance {
    voice: unknown;
    lang: string;
    rate: number;
    onstart: ((e?: unknown) => void) | null;
    onboundary: ((e: { name?: string; charIndex: number }) => void) | null;
    onend: ((e?: unknown) => void) | null;
    onerror: ((e: { error?: string }) => void) | null;
}

/** What of `speechSynthesis` is used. */
export interface Speaker {
    speaking?: boolean;
    pending?: boolean;
    speak(utterance: never): void;
    cancel(): void;
}

/** How long the voice has to start (the first sound comes about 150 to 300 ms after `start`). */
export const START_MS = 2500;
/** How long the voice may go without a word or an end before it counts as lost. A long word at the lowest speed takes about a second. */
export const STALL_MS = 3000;
/** The least time a voice takes for a word, at normal speed. A voice that ends sooner without a word position said nothing. */
const MIN_WORD_MS = 60;
/** A voice that lets down this many sentences in a row is not asked again until `retry()`: the learner turns the voice on, or a new step begins. */
const GIVE_UP_AFTER = 2;

/** Where each word of a text starts: the same words as `wordsOf` (white space apart), by position. */
export const wordStarts = (text: string): number[] => Array.from(text.matchAll(/\S+/g), (m) => m.index ?? 0);

/** How many words have started by a character position: the number of words shown when the voice reaches it. */
export const wordsStartedAt = (starts: readonly number[], charIndex: number): number => {
    let n = 0;
    while (n < starts.length && starts[n] <= charIndex) n++;
    return n;
};

const RATE_MIN = 0.75;
const RATE_MAX = 1.5;

const browserUtterance = (text: string): Utterance => new window.SpeechSynthesisUtterance(text) as unknown as Utterance;

export interface VoiceSourceOptions {
    synth: Speaker;
    voice: VoiceInfo;
    /** Makes the utterance; the browser's own unless a test says otherwise. */
    make?: (text: string) => Utterance;
    /** What goes on when the voice lets a sentence down. */
    fallback?: WordSource;
}

/** What the voice has done of the sentence being told, kept while the learner pauses, changes the speed or mutes and unmutes. */
interface Memory {
    text: string;
    /** The voice has said the sentence to its end. */
    done: boolean;
    /** How many words the voice has begun to say, whatever is shown: with reduced motion all words are shown from the start. */
    reached: number;
    /** How much of the board's time after the last word has passed already, at normal speed. */
    spent: number;
}

export type VoiceSource = WordSource & {
    /** Asks the voice again after it was given up (the learner turned it on, or a new step begins). */
    retry(): void;
};

export const createVoiceSource = ({ synth, voice, make = browserUtterance, fallback = timerSource }: VoiceSourceOptions): VoiceSource => {
    // the utterances being spoken, kept here so that the browser does not collect one before it has ended (it would never say `end`)
    const held = new Set<Utterance>();
    let letDown = 0;
    let memory: Memory | undefined;

    return {
        retry: () => {
            letDown = 0;
        },
        start(job: WordJob, listener: WordListener) {
            const begun = performance.now();
            // a sentence started from its beginning is new; one started again goes on from what was done
            if (job.from === 0 || memory?.text !== job.text) memory = { text: job.text, done: false, reached: 0, spent: 0 };
            const mem = memory;
            const spent0 = mem.spent;
            const settleLeft = Math.max(0, job.settleMs - spent0);
            const starts = wordStarts(job.text);
            const rate = Math.min(RATE_MAX, Math.max(RATE_MIN, job.rate > 0 ? job.rate : 1));
            let shown = job.instant ? job.words : job.from;
            /** When the last word was shown: the board's time to settle counts from then. */
            let lastWordAt: number | undefined = shown >= job.words ? begun : undefined;
            let over = false;
            let ended = false;
            let heard = false;
            let timer: ReturnType<typeof setTimeout> | undefined;
            let instead: { stop(): void } | undefined;
            let utterance: Utterance | undefined;

            const cancelVoice = () => {
                if (utterance && !ended) synth.cancel();
                if (utterance) {
                    held.delete(utterance);
                    // the stale events of this utterance are ignored from now on
                    utterance.onstart = utterance.onboundary = utterance.onend = utterance.onerror = null;
                }
            };
            const stopAll = () => {
                over = true;
                clearTimeout(timer);
                cancelVoice();
                instead?.stop();
                instead = undefined;
            };
            const watch = (ms: number, then: () => void) => {
                clearTimeout(timer);
                timer = setTimeout(then, ms);
            };
            const show = (n: number) => {
                const next = Math.min(job.words, n);
                if (next <= shown) return;
                shown = next;
                if (shown >= job.words && lastWordAt === undefined) lastWordAt = performance.now();
                listener.onWords(shown);
            };
            const finish = () => {
                if (over) return;
                stopAll();
                letDown = 0;
                memory = undefined;
                listener.onFinish();
            };
            // the learner stops it (a pause, a new speed, the voice muted): what has passed of the board's time is not to be counted again
            const stop = () => {
                if (!over && lastWordAt !== undefined) mem.spent = spent0 + (performance.now() - lastWordAt) * rate;
                stopAll();
            };
            const handOver = () => {
                if (over) return;
                // the timer goes on from the word shown, and keeps what is left of the board's time
                const now = performance.now();
                const spent = lastWordAt === undefined ? 0 : (now - lastWordAt) * rate;
                const rest: WordJob = { ...job, from: shown, settleMs: Math.max(0, settleLeft - spent) };
                letDown += 1;
                clearTimeout(timer);
                cancelVoice();
                utterance = undefined;
                listener.onFallback?.();
                instead = fallback.start(rest, listener);
            };

            // nothing to say, or a voice that failed again and again: the timer alone
            if (starts.length === 0 || job.words === 0) {
                instead = fallback.start(job, listener);
                return { stop: stopAll };
            }
            if (letDown >= GIVE_UP_AFTER) {
                listener.onFallback?.();
                instead = fallback.start(job, listener);
                return { stop: stopAll };
            }

            // the voice has said all of it: only the board's time is left, and nothing is said again
            if (mem.done) {
                lastWordAt = begun;
                listener.onWords(job.words);
                watch(settleLeft / rate, finish);
                return { stop };
            }

            // starting again after a pause, a change of speed or the voice turned on: at the word that was being said
            const reached0 = job.instant ? mem.reached : Math.max(job.from, mem.reached);
            const offset = reached0 > 0 ? starts[Math.min(reached0, starts.length) - 1] : 0;
            const u = make(job.text.slice(offset));
            utterance = u;
            held.add(u);
            u.voice = voice;
            u.lang = voice.lang;
            u.rate = rate;
            // an event counts only while this utterance is the one being spoken
            const live = () => !over && utterance === u;
            u.onstart = () => {
                if (live()) watch(STALL_MS, handOver);
            };
            u.onboundary = (e) => {
                if (!live() || e.name === 'sentence' || !Number.isFinite(e.charIndex)) return;
                watch(STALL_MS, handOver);
                heard = true;
                const said = wordsStartedAt(starts, offset + e.charIndex);
                mem.reached = Math.max(mem.reached, said);
                if (!job.instant) show(said);
                else if (said >= job.words) lastWordAt ??= performance.now();
            };
            u.onend = () => {
                if (!live()) return;
                ended = true;
                held.delete(u);
                clearTimeout(timer);
                // an end with no word before it, sooner than any voice can speak, is a voice that said nothing
                if (!heard && performance.now() - begun < (MIN_WORD_MS * Math.max(1, job.words - reached0)) / rate) {
                    handOver();
                    return;
                }
                mem.done = true;
                mem.reached = job.words;
                if (!job.instant) show(job.words);
                lastWordAt ??= performance.now();
                // the board needs its time after the last word; the voice's own silent tail counts as part of it
                const wait = Math.max(0, lastWordAt + settleLeft / rate - performance.now());
                if (wait === 0) finish();
                else watch(wait, finish);
            };
            u.onerror = (e) => {
                // a stopped voice reports an error too: that is no failure
                if (!live() || e.error === 'interrupted' || e.error === 'canceled') return;
                handOver();
            };

            // the first word needs no wait
            listener.onWords(shown);
            if (job.instant) lastWordAt = begun;
            watch(START_MS, handOver);
            try {
                if (synth.speaking || synth.pending) synth.cancel();
                synth.speak(u as never);
            } catch {
                handOver();
            }
            return { stop };
        },
    };
};
