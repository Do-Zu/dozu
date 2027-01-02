import type { Clip, Sound } from '@/lib/reading-voice/reading.types';
import type { SpeechCache } from '@/lib/reading-voice/speechCache';
import { wordStartTimes, wordsStartedBy } from './wordTimes';
import type { WordJob, WordListener, WordSource } from './wordSource';

/**
 * The words by the Dozu voice: a sound made on this computer (`apps/api/src/reading-voice`) is played, and the words are shown as
 * it reaches them. The model says nothing of where its words are, so they are placed by estimate (`wordTimes.ts`). It keeps the
 * promises of `voiceSource.ts`: a pause, a new speed or the voice muted and turned on again go on from the word that was being
 * said; only one sound plays at a time; a sentence is never stuck. Whenever it lets a sentence down (too slow, broken), the next
 * voice in the order (a Windows voice, else the timer) goes on from the same word.
 */

/** Why the voice let a sentence down: it was not ready in time, or it did not work. */
export type LetDown = 'slow' | 'broken';

/** How long the sound has to start once it is there. */
export const START_MS = 2500;
/** How long the sound may stand still before it counts as lost. */
export const STALL_MS = 3000;
/** How long a sentence that is needed may take to be made, before the next voice reads it. The first one includes loading the model. */
export const LATE_MS = 8000;
export const FIRST_LATE_MS = 15000;
/** The voice that lets this many sentences down in a row is not asked again until `retry()`. */
export const GIVE_UP_AFTER = 2;
const TICK_MS = 40;
const RATE_MIN = 0.75;
const RATE_MAX = 1.5;

/** The same words as `wordsOf`: what the captions show. */
const wordsIn = (text: string): string[] => text.split(/\s+/).filter(Boolean);

/** What the voice has done of the sentence being told, kept while the learner pauses, changes the speed or mutes and unmutes. */
interface Memory {
    text: string;
    /** The voice has said the sentence to its end. */
    done: boolean;
    /** How many words have started, whatever is shown: with reduced motion all words are shown from the start. */
    reached: number;
    /** How much of the board's time after the last word has passed already, at normal speed. */
    spent: number;
}

export interface Next {
    source: WordSource;
    /** The next voice reads aloud (a Windows voice): what is said is then not announced to a screen reader as well. */
    reads: boolean;
}

export interface ReadingSourceOptions {
    clips: Pick<SpeechCache, 'need' | 'peek' | 'abandon'>;
    /** The next voice in the order, asked each time it is needed, for the Windows voice may come and go. */
    next: () => Next;
    /** The voice let down two sentences in a row: the rest of the explanation goes to the next voice. Said once. */
    onGiveUp?: (reason: LetDown) => void;
    /** The voice is being waited for: a sentence is being made and is not there yet. */
    onWaiting?: (waiting: boolean) => void;
    /** The Local Service says the voice is not there (it was deleted). */
    onGone?: () => void;
    lateMs?: number;
    firstLateMs?: number;
}

export type ReadingSource = WordSource & {
    /** Asks the voice again after it gave up (the learner turned it on, or a new explanation begins). */
    retry(): void;
    /** Why the voice gave up, if it did. */
    givenUp(): LetDown | null;
};

export const createReadingSource = (options: ReadingSourceOptions): ReadingSource => {
    const { clips, next, onGiveUp, onWaiting, onGone } = options;
    let letDown = 0;
    let given: LetDown | null = null;
    let madeOne = false;
    let memory: Memory | undefined;

    return {
        retry: () => {
            letDown = 0;
            given = null;
        },
        givenUp: () => given,
        start(job: WordJob, listener: WordListener) {
            const begun = performance.now();
            // a sentence started from its beginning is new; one started again goes on from what was done
            if (job.from === 0 || memory?.text !== job.text) memory = { text: job.text, done: false, reached: 0, spent: 0 };
            const mem = memory;
            const spent0 = mem.spent;
            const settleLeft = Math.max(0, job.settleMs - spent0);
            const words = wordsIn(job.text);
            const rate = Math.min(RATE_MAX, Math.max(RATE_MIN, job.rate > 0 ? job.rate : 1));
            let shown = job.instant ? job.words : job.from;
            /** When the last word was shown: the board's time to settle counts from then. */
            let lastWordAt: number | undefined = shown >= job.words ? begun : undefined;
            let over = false;
            let waiting = false;
            let timer: ReturnType<typeof setTimeout> | undefined;
            let ticker: ReturnType<typeof setInterval> | undefined;
            let sound: Sound | undefined;
            let instead: { stop(): void } | undefined;

            const setWaiting = (now: boolean) => {
                if (waiting === now) return;
                waiting = now;
                onWaiting?.(now);
            };
            const endSound = () => {
                clearInterval(ticker);
                ticker = undefined;
                if (sound) {
                    sound.onended = sound.onerror = null;
                    sound.pause();
                    sound.release();
                    sound = undefined;
                }
            };
            const stopAll = () => {
                over = true;
                clearTimeout(timer);
                endSound();
                setWaiting(false);
                instead?.stop();
                instead = undefined;
            };
            const watch = (ms: number, then: () => void) => {
                clearTimeout(timer);
                timer = setTimeout(then, ms);
            };
            const show = (n: number) => {
                const more = Math.min(job.words, n);
                if (more <= shown) return;
                shown = more;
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
            const handOver = (reason: LetDown) => {
                if (over) return;
                // the next voice goes on from the word shown, and keeps what is left of the board's time
                const spent = lastWordAt === undefined ? 0 : (performance.now() - lastWordAt) * rate;
                const rest: WordJob = { ...job, from: shown, settleMs: Math.max(0, settleLeft - spent) };
                letDown += 1;
                clearTimeout(timer);
                endSound();
                setWaiting(false);
                // a sentence that was let down is not made on, and not asked for again
                clips.abandon(job.text);
                const following = next();
                // a Windows voice that cannot read it says so itself; the timer cannot
                if (!following.reads) listener.onFallback?.();
                instead = following.source.start(rest, listener);
                if (letDown >= GIVE_UP_AFTER && given === null) {
                    given = reason;
                    onGiveUp?.(reason);
                }
            };

            // nothing to say: the next voice, which counts its words on the timer
            if (words.length === 0 || job.words === 0) {
                instead = next().source.start(job, listener);
                return { stop: stopAll };
            }
            // a voice that let down again and again: the next one, until `retry()`
            if (given !== null) {
                const following = next();
                if (!following.reads) listener.onFallback?.();
                instead = following.source.start(job, listener);
                return { stop: stopAll };
            }

            // the voice has said all of it: only the board's time is left, and nothing is said again
            if (mem.done) {
                lastWordAt = begun;
                listener.onWords(job.words);
                watch(settleLeft / rate, finish);
                return { stop };
            }

            const reached0 = job.instant ? mem.reached : Math.max(job.from, mem.reached);

            const play = (clip: Clip) => {
                madeOne = true;
                setWaiting(false);
                const starts = wordStartTimes(words, clip.weights, clip.seconds);
                // starting again after a pause, a change of speed or the voice turned on: at the word that was being said
                const offset = reached0 > 0 ? (starts[Math.min(reached0, starts.length) - 1] ?? 0) : 0;
                let playing: Sound;
                try {
                    playing = clip.open();
                    sound = playing;
                    playing.playbackRate = rate;
                    playing.currentTime = offset;
                } catch {
                    handOver('broken');
                    return;
                }
                let moved = false;
                let lastTime = offset;
                let lastMoveAt = performance.now();
                let endedBy: ReturnType<typeof setTimeout> | undefined;
                const ended = () => {
                    if (over) return;
                    clearTimeout(endedBy);
                    // an end with no time gone by, though there was some to go, is a sound that said nothing
                    if (!moved && clip.seconds - offset > 0.3) {
                        handOver('broken');
                        return;
                    }
                    mem.done = true;
                    mem.reached = job.words;
                    endSound();
                    if (!job.instant) show(job.words);
                    lastWordAt ??= performance.now();
                    // the board needs its time after the last word; the sound's own tail counts as part of it
                    const wait = Math.max(0, lastWordAt + settleLeft / rate - performance.now());
                    if (wait === 0) finish();
                    else watch(wait, finish);
                };
                playing.onended = ended;
                playing.onerror = () => handOver('broken');
                const tick = () => {
                    if (over || !sound) return;
                    const t = sound.currentTime;
                    const now = performance.now();
                    if (t !== lastTime) {
                        lastTime = t;
                        lastMoveAt = now;
                        moved = true;
                    } else if (t >= clip.seconds - 0.05) {
                        // at the very end the time stands still until the end is reported; if it is not, it is taken as reported
                        endedBy ??= setTimeout(ended, 1000);
                    } else if (now - lastMoveAt > STALL_MS) {
                        handOver('broken');
                        return;
                    }
                    const said = wordsStartedBy(starts, t);
                    mem.reached = Math.max(mem.reached, said);
                    if (!job.instant) show(said);
                    else if (said >= job.words) lastWordAt ??= now;
                };
                watch(START_MS, () => handOver('broken'));
                let started: Promise<void>;
                try {
                    started = playing.play();
                } catch {
                    handOver('broken');
                    return;
                }
                started.then(
                    () => {
                        if (over || sound !== playing) return;
                        clearTimeout(timer);
                        lastMoveAt = performance.now();
                        ticker = setInterval(tick, TICK_MS);
                        tick();
                    },
                    () => {
                        if (!over && sound === playing) handOver('broken');
                    },
                );
            };

            // the first word needs no wait
            listener.onWords(shown);
            if (job.instant) lastWordAt = begun;

            const ready = clips.peek(job.text);
            const asked = clips.need(job.text);
            if (ready) {
                play(ready);
                return { stop };
            }
            setWaiting(true);
            watch(madeOne ? (options.lateMs ?? LATE_MS) : (options.firstLateMs ?? FIRST_LATE_MS), () => handOver('slow'));
            const got = (clip: Clip) => {
                if (over) return;
                clearTimeout(timer);
                play(clip);
            };
            asked.then(got, (error: { failure?: string }) => {
                if (over) return;
                if (error?.failure === 'not_installed') onGone?.();
                handOver('broken');
            });
            return { stop };
        },
    };
};
