import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Clip, Sound } from '@/lib/reading-voice/reading.types';
import { SpeechError } from '@/lib/reading-voice/reading.types';
import { FIRST_LATE_MS, GIVE_UP_AFTER, LATE_MS, START_MS, STALL_MS, createReadingSource, type Next } from '../readingSource';
import { timerSource, WORD_MS, type WordJob, type WordSource } from '../wordSource';

/** A sound that plays by the clock (which the tests hold): what an `<audio>` element does, without a browser. */
class FakeSound implements Sound {
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    rate = 1;
    plays = 0;
    released = false;
    frozen = false;
    playing = false;
    private base = 0;
    private anchor = 0;
    private end: ReturnType<typeof setTimeout> | undefined;
    constructor(
        readonly seconds: number,
        private readonly all: FakeSound[],
    ) {
        all.push(this);
    }
    get currentTime(): number {
        if (!this.playing || this.frozen) return this.base;
        return Math.min(this.seconds, this.base + ((performance.now() - this.anchor) / 1000) * this.rate);
    }
    set currentTime(t: number) {
        this.base = t;
        this.anchor = performance.now();
    }
    get playbackRate() {
        return this.rate;
    }
    set playbackRate(r: number) {
        this.rate = r;
    }
    play() {
        this.plays += 1;
        this.anchor = performance.now();
        this.playing = true;
        this.end = setTimeout(() => this.finish(), ((this.seconds - this.base) / this.rate) * 1000);
        return Promise.resolve();
    }
    pause() {
        if (this.playing) this.base = this.currentTime;
        this.playing = false;
        clearTimeout(this.end);
    }
    finish() {
        if (this.frozen) return;
        this.base = this.seconds;
        this.playing = false;
        this.onended?.();
    }
    release() {
        this.released = true;
        this.pause();
    }
}

/** The Local Service as the source sees it: clips that are there, and ones that are made when the test says so. */
const setup = (options: { seconds?: number; ready?: boolean; late?: number } = {}) => {
    const sounds: FakeSound[] = [];
    const made = new Map<string, Clip>();
    const waiting = new Map<string, { resolve: (c: Clip) => void; reject: (e: unknown) => void }>();
    const clipOf = (text: string, seconds = options.seconds ?? 3): Clip => ({
        seconds,
        weights: text.split(/\s+/).filter(Boolean).map(() => 4),
        open: () => new FakeSound(seconds, sounds),
        release: () => undefined,
    });
    const clips = {
        peek: (text: string) => made.get(text),
        need: vi.fn((text: string) => {
            const have = made.get(text);
            if (have) return Promise.resolve(have);
            return new Promise<Clip>((resolve, reject) => waiting.set(text, { resolve, reject }));
        }),
        // the real cache stops the request it gave up on, and the one waiting for it is told so
        abandon: vi.fn((text: string) => {
            waiting.get(text)?.reject({ failure: 'cancelled' });
            waiting.delete(text);
        }),
    };
    if (options.ready !== false) {
        for (const text of ['alpha beta gamma', 'alpha beta gamma delta']) made.set(text, clipOf(text));
    }
    const fallbackStarts: WordJob[] = [];
    const recorder: WordSource = {
        start(job, listener) {
            fallbackStarts.push(job);
            return timerSource.start(job, listener);
        },
    };
    const state = { reads: false };
    const next = (): Next => ({ source: recorder, reads: state.reads });
    const onGiveUp = vi.fn();
    const onWaiting = vi.fn();
    const onGone = vi.fn();
    const source = createReadingSource({ clips, next, onGiveUp, onWaiting, onGone });
    return {
        source,
        sounds,
        clips,
        made,
        state,
        onGiveUp,
        onWaiting,
        onGone,
        fallbackStarts,
        /** The Local Service finishes a sentence. */
        make: async (text: string, seconds?: number) => {
            const clip = clipOf(text, seconds);
            made.set(text, clip);
            waiting.get(text)?.resolve(clip);
            await Promise.resolve();
        },
        fail: async (text: string, error: unknown) => {
            waiting.get(text)?.reject(error);
            await Promise.resolve();
            await Promise.resolve();
        },
    };
};

const job = (extra: Partial<WordJob> = {}): WordJob => ({ text: 'alpha beta gamma', words: 3, from: 0, settleMs: 1000, rate: 1, instant: false, ...extra });

const listen = () => {
    const shown: number[] = [];
    return { shown, onWords: (n: number) => shown.push(n), onFinish: vi.fn(), onFallback: vi.fn() };
};

/** Lets the time go by in steps, so the source's own clock sees it. */
const wait = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the reading source', () => {
    it('plays the sentence at the speed asked and shows the words as the sound reaches them', async () => {
        const { source, sounds } = setup({ seconds: 3 });
        const l = listen();
        source.start(job({ rate: 1.25 }), l);
        expect(sounds).toHaveLength(1);
        expect(sounds[0].rate).toBe(1.25);
        expect(l.shown).toEqual([0]);
        await wait(0);
        expect(l.shown.at(-1)).toBe(1);
        // the three words share 3 seconds, and a second of sound takes 0.8 s at 1.25 times the speed
        await wait(800 * 1.3);
        expect(l.shown.at(-1)).toBe(2);
        await wait(800 * 1.3);
        expect(l.shown.at(-1)).toBe(3);
        expect(l.onFinish).not.toHaveBeenCalled();
    });

    it('keeps the speed in the range of the speed button', () => {
        const { source, sounds } = setup();
        source.start(job({ rate: 3 }), listen());
        source.start(job({ rate: 0.1 }), listen());
        expect(sounds.map((s) => s.rate)).toEqual([1.5, 0.75]);
    });

    it('never takes a word back or shows more words than there are', async () => {
        const { source } = setup({ seconds: 3 });
        const l = listen();
        source.start(job(), l);
        await wait(5000);
        expect(l.shown).toEqual([0, 1, 2, 3]);
    });

    it('waits for the sentence that is not there yet, shows no word and says it is waiting', async () => {
        const { source, sounds, make, onWaiting } = setup({ ready: false });
        const l = listen();
        source.start(job(), l);
        expect(onWaiting).toHaveBeenLastCalledWith(true);
        await wait(3000);
        expect(l.shown).toEqual([0]);
        expect(sounds).toHaveLength(0);
        await make('alpha beta gamma');
        await wait(0);
        expect(onWaiting).toHaveBeenLastCalledWith(false);
        expect(sounds).toHaveLength(1);
        expect(l.shown.at(-1)).toBe(1);
        expect(l.onFallback).not.toHaveBeenCalled();
    });

    it('does not say it is waiting for a sentence that is there', () => {
        const { source, onWaiting } = setup();
        source.start(job(), listen());
        expect(onWaiting).not.toHaveBeenCalled();
    });

    describe('finishing', () => {
        it('finishes when the sound has ended and the board has had its time, counted from the last word', async () => {
            const { source } = setup({ seconds: 3 });
            const l = listen();
            source.start(job({ settleMs: 3000 }), l);
            await wait(0);
            // the last word starts at about two thirds of the sound; the board needs 3000 ms after it
            await wait(3000);
            expect(l.onFinish).not.toHaveBeenCalled();
            await wait(2100);
            expect(l.shown.at(-1)).toBe(3);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('waits for the sound to end when that is later than the board needs', async () => {
            const { source } = setup({ seconds: 6 });
            const l = listen();
            source.start(job({ settleMs: 100 }), l);
            await wait(5900);
            expect(l.onFinish).not.toHaveBeenCalled();
            await wait(200);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('settles faster at a higher speed, as the timer does', async () => {
            const { source } = setup({ seconds: 1 });
            const l = listen();
            source.start(job({ settleMs: 3000, rate: 1.5 }), l);
            await wait(1990);
            expect(l.onFinish).not.toHaveBeenCalled();
            await wait(2000);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('finishes only once, and no sound is left', async () => {
            const { source, sounds } = setup({ seconds: 1 });
            const l = listen();
            source.start(job({ settleMs: 0 }), l);
            await wait(20000);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
            expect(l.onFallback).not.toHaveBeenCalled();
            expect(sounds.every((s) => s.released)).toBe(true);
        });

        it('with reduced motion shows all words at once, counts the settling time from the start and waits for the sound', async () => {
            const { source } = setup({ seconds: 4 });
            const l = listen();
            source.start(job({ instant: true, settleMs: 500 }), l);
            expect(l.shown).toEqual([3]);
            await wait(3900);
            expect(l.onFinish).not.toHaveBeenCalled();
            await wait(200);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
            expect(l.shown).toEqual([3]);
        });
    });

    describe('starting again after a pause, a new speed, or the voice turned on', () => {
        it('goes on at the word that was being said, not at the start of the sentence', async () => {
            const { source, sounds } = setup({ seconds: 3 });
            const running = source.start(job(), listen());
            await wait(1300);
            running.stop();
            expect(sounds[0].released).toBe(true);
            const l = listen();
            source.start(job({ from: 2 }), l);
            expect(sounds).toHaveLength(2);
            expect(sounds[1].currentTime).toBeGreaterThan(0.5);
            expect(sounds[1].currentTime).toBeLessThan(1.6);
            expect(l.shown).toEqual([2]);
        });

        it('starts at the first word when none was shown', () => {
            const { source, sounds } = setup();
            source.start(job({ from: 0 }), listen());
            expect(sounds[0].currentTime).toBe(0);
        });

        it('says the last word again when everything was shown already but the sound was cut off', async () => {
            const { source, sounds } = setup({ seconds: 3 });
            const running = source.start(job(), listen());
            await wait(2500);
            running.stop();
            source.start(job({ from: 3 }), listen());
            expect(sounds).toHaveLength(2);
            expect(sounds[1].currentTime).toBeGreaterThan(1.5);
        });

        it('says nothing again once the sound has ended, and waits only for what is left of the board’s time', async () => {
            const { source, sounds } = setup({ seconds: 2 });
            const running = source.start(job({ settleMs: 5000 }), listen());
            // the last word starts at about 1.4 s; the sound ends at 2 s; the board has had 800 ms of its 5000
            await wait(2200);
            running.stop();
            await wait(60000);
            const l = listen();
            source.start(job({ from: 3, settleMs: 5000 }), l);
            expect(sounds).toHaveLength(1);
            expect(l.shown).toEqual([3]);
            await wait(3999);
            expect(l.onFinish).not.toHaveBeenCalled();
            await wait(1300);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('starts a sentence from its beginning afresh, though it was told to its end before', async () => {
            const { source, sounds } = setup({ seconds: 1 });
            const running = source.start(job({ settleMs: 5000 }), listen());
            await wait(1500);
            running.stop();
            source.start(job({ from: 0 }), listen());
            expect(sounds).toHaveLength(2);
            expect(sounds[1].currentTime).toBe(0);
        });

        it('does not take what was said of another sentence for this one', async () => {
            const { source, sounds } = setup({ seconds: 4 });
            const running = source.start(job(), listen());
            await wait(2500);
            running.stop();
            source.start(job({ text: 'alpha beta gamma delta', words: 4, from: 2 }), listen());
            expect(sounds[1].currentTime).toBeGreaterThanOrEqual(1);
            expect(sounds[1].currentTime).toBeLessThan(2.2);
        });

        it('with reduced motion goes on at the word that was being said, not at the last word', async () => {
            const { source, sounds } = setup({ seconds: 3 });
            const running = source.start(job({ instant: true }), listen());
            await wait(1300);
            running.stop();
            // the page shows all 3 words: `from` is 3, the voice was at the second
            source.start(job({ instant: true, from: 3 }), listen());
            expect(sounds[1].currentTime).toBeGreaterThan(0.5);
            expect(sounds[1].currentTime).toBeLessThan(1.6);
        });

        it('goes on from the word shown when more than the sound got to is shown (the timer went on while muted)', async () => {
            const { source, sounds } = setup({ seconds: 3 });
            const running = source.start(job(), listen());
            await wait(100);
            running.stop();
            source.start(job({ from: 3 }), listen());
            expect(sounds[1].currentTime).toBeGreaterThan(1.5);
        });
    });

    describe('stopping', () => {
        it('stops the sound at once and reports nothing afterwards', async () => {
            const { source, sounds } = setup({ seconds: 2 });
            const l = listen();
            const running = source.start(job(), l);
            await wait(500);
            running.stop();
            expect(sounds[0].released).toBe(true);
            expect(sounds[0].playing).toBe(false);
            const before = [...l.shown];
            await wait(60000);
            expect(l.shown).toEqual(before);
            expect(l.onFinish).not.toHaveBeenCalled();
            expect(l.onFallback).not.toHaveBeenCalled();
        });

        it('ignores a sentence that arrives after the learner stopped', async () => {
            const { source, sounds, make } = setup({ ready: false });
            const l = listen();
            const running = source.start(job(), l);
            running.stop();
            await make('alpha beta gamma');
            await wait(1000);
            expect(sounds).toHaveLength(0);
            expect(l.shown).toEqual([0]);
        });

        it('plays one sound at a time, whatever the learner does', async () => {
            const { source, sounds } = setup({ seconds: 3 });
            for (let i = 0; i < 5; i++) {
                source.start(job({ from: i % 3 }), listen()).stop();
            }
            source.start(job(), listen());
            await wait(100);
            expect(sounds.filter((s) => s.playing)).toHaveLength(1);
        });

        it('stops the next voice as well when it has taken over', async () => {
            const { source, state, fallbackStarts } = setup({ ready: false });
            state.reads = false;
            const l = listen();
            const running = source.start(job(), l);
            await wait(FIRST_LATE_MS);
            expect(fallbackStarts).toHaveLength(1);
            running.stop();
            await wait(60000);
            expect(l.onFinish).not.toHaveBeenCalled();
        });
    });

    describe('when the voice lets the sentence down, the next voice goes on from the same word', () => {
        it('is not ready in time: the first sentence has longer, and the timer goes on', async () => {
            const { source, clips, fallbackStarts } = setup({ ready: false });
            const l = listen();
            source.start(job({ settleMs: 300 }), l);
            await wait(FIRST_LATE_MS - 1);
            expect(l.onFallback).not.toHaveBeenCalled();
            await wait(1);
            expect(l.onFallback).toHaveBeenCalledTimes(1);
            expect(clips.abandon).toHaveBeenCalledWith('alpha beta gamma');
            expect(fallbackStarts).toEqual([expect.objectContaining({ from: 0 })]);
            await wait(WORD_MS * 3 + 400);
            expect(l.shown.at(-1)).toBe(3);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('counts one let-down, and starts the next voice once, when the request it gave up on is cancelled', async () => {
            const { source, fallbackStarts, onGiveUp, clips } = setup({ ready: false });
            const l = listen();
            source.start(job({ settleMs: 300 }), l);
            await wait(FIRST_LATE_MS);
            await wait(10);
            expect(clips.abandon).toHaveBeenCalledTimes(1);
            expect(fallbackStarts).toHaveLength(1);
            expect(l.onFallback).toHaveBeenCalledTimes(1);
            expect(onGiveUp).not.toHaveBeenCalled();
        });

        it('later sentences have less time than the first', async () => {
            const { source, make, state } = setup({ ready: false });
            state.reads = false;
            const first = listen();
            source.start(job({ settleMs: 0 }), first);
            await make('alpha beta gamma');
            await wait(20000);
            expect(first.onFinish).toHaveBeenCalledTimes(1);
            const l = listen();
            source.start(job({ text: 'alpha beta gamma delta', words: 4, settleMs: 0 }), l);
            await wait(LATE_MS - 1);
            expect(l.onFallback).not.toHaveBeenCalled();
            await wait(1);
            expect(l.onFallback).toHaveBeenCalledTimes(1);
        });

        it('the request failed', async () => {
            const { source, fail, fallbackStarts } = setup({ ready: false });
            const l = listen();
            source.start(job(), l);
            await fail('alpha beta gamma', new SpeechError('failed', 'down'));
            expect(l.onFallback).toHaveBeenCalledTimes(1);
            expect(fallbackStarts).toHaveLength(1);
        });

        it('says the voice is gone when the Local Service says it is not installed', async () => {
            const { source, fail, onGone } = setup({ ready: false });
            source.start(job(), listen());
            await fail('alpha beta gamma', new SpeechError('not_installed', 'gone'));
            expect(onGone).toHaveBeenCalledTimes(1);
        });

        it('the sound does not start in time', async () => {
            const sounds: FakeSound[] = [];
            const clip: Clip = { seconds: 3, weights: [4, 4, 4], open: () => Object.assign(new FakeSound(3, sounds), { play: () => new Promise<void>(() => undefined) }), release: () => undefined };
            const fallbackStarts: WordJob[] = [];
            const source = createReadingSource({
                clips: { peek: () => clip, need: async () => clip, abandon: vi.fn() },
                next: () => ({ source: { start: (j, li) => (fallbackStarts.push(j), timerSource.start(j, li)) }, reads: false }),
            });
            const l = listen();
            source.start(job(), l);
            await wait(START_MS - 1);
            expect(l.onFallback).not.toHaveBeenCalled();
            await wait(1);
            expect(l.onFallback).toHaveBeenCalledTimes(1);
            expect(sounds[0].released).toBe(true);
        });

        it('the browser refuses to play it', async () => {
            const sounds: FakeSound[] = [];
            const clip: Clip = { seconds: 3, weights: [4, 4, 4], open: () => Object.assign(new FakeSound(3, sounds), { play: () => Promise.reject(new Error('NotAllowedError')) }), release: () => undefined };
            const source = createReadingSource({ clips: { peek: () => clip, need: async () => clip, abandon: vi.fn() }, next: () => ({ source: timerSource, reads: false }) });
            const l = listen();
            source.start(job(), l);
            await wait(0);
            expect(l.onFallback).toHaveBeenCalledTimes(1);
        });

        it('the sound fails halfway: from the same word', async () => {
            const { source, sounds } = setup({ seconds: 3 });
            const l = listen();
            source.start(job({ settleMs: 100 }), l);
            await wait(1300);
            expect(l.shown.at(-1)).toBe(2);
            sounds[0].onerror?.();
            expect(l.onFallback).toHaveBeenCalledTimes(1);
            expect(l.shown.at(-1)).toBe(2);
            await wait(WORD_MS + 100);
            expect(l.shown.at(-1)).toBe(3);
            await wait(200);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('the sound stands still', async () => {
            const { source, sounds } = setup({ seconds: 3 });
            const l = listen();
            source.start(job({ settleMs: 100 }), l);
            await wait(1300);
            sounds[0].frozen = true;
            await wait(STALL_MS - 100);
            expect(l.onFallback).not.toHaveBeenCalled();
            await wait(200);
            expect(l.onFallback).toHaveBeenCalledTimes(1);
            expect(sounds[0].released).toBe(true);
        });

        it('never reports its end, and the board’s time is counted from the last word, not from the failure', async () => {
            const { source, sounds } = setup({ seconds: 2 });
            const l = listen();
            source.start(job({ settleMs: 5000 }), l);
            await wait(100);
            sounds[0].onended = null;
            sounds[0].finish = () => undefined;
            // the time stands still at the end; an end that is not reported is taken as reported after a second
            await wait(1400 + 1000);
            expect(l.shown.at(-1)).toBe(3);
            expect(l.onFallback).not.toHaveBeenCalled();
        });

        it('ends at once, having said nothing', async () => {
            const sounds: FakeSound[] = [];
            const clip: Clip = {
                seconds: 3,
                weights: [4, 4, 4],
                open: () => Object.assign(new FakeSound(3, sounds), { play: () => ((setTimeout(() => sounds[0].onended?.(), 10)), Promise.resolve()) }),
                release: () => undefined,
            };
            const source = createReadingSource({ clips: { peek: () => clip, need: async () => clip, abandon: vi.fn() }, next: () => ({ source: timerSource, reads: false }) });
            const l = listen();
            source.start(job({ settleMs: 100 }), l);
            await wait(20);
            expect(l.onFallback).toHaveBeenCalledTimes(1);
        });

        it('does not say a Windows voice that reads on is a voice that failed', async () => {
            const { source, fail, state } = setup({ ready: false });
            state.reads = true;
            const l = listen();
            source.start(job(), l);
            await fail('alpha beta gamma', new SpeechError('failed', 'down'));
            expect(l.onFallback).not.toHaveBeenCalled();
        });

        it('stops asking after two sentences in a row, says so once, and asks again when told to', async () => {
            const { source, fail, clips, onGiveUp, fallbackStarts } = setup({ ready: false });
            for (let i = 0; i < GIVE_UP_AFTER; i++) {
                source.start(job({ settleMs: 0 }), listen());
                await fail('alpha beta gamma', new SpeechError('failed', 'down'));
            }
            expect(onGiveUp).toHaveBeenCalledTimes(1);
            expect(onGiveUp).toHaveBeenCalledWith('broken');
            expect(source.givenUp()).toBe('broken');
            const asked = clips.need.mock.calls.length;
            const third = listen();
            source.start(job({ settleMs: 0 }), third);
            expect(clips.need.mock.calls.length).toBe(asked);
            expect(third.onFallback).toHaveBeenCalledTimes(1);
            expect(fallbackStarts).toHaveLength(3);
            expect(onGiveUp).toHaveBeenCalledTimes(1);
            source.retry();
            expect(source.givenUp()).toBeNull();
            source.start(job({ settleMs: 0 }), listen());
            expect(clips.need.mock.calls.length).toBe(asked + 1);
        });

        it('says it was too slow when the sentences were late', async () => {
            const { source, onGiveUp } = setup({ ready: false });
            source.start(job({ settleMs: 0 }), listen());
            await wait(FIRST_LATE_MS);
            source.start(job({ settleMs: 0 }), listen());
            await wait(FIRST_LATE_MS);
            expect(onGiveUp).toHaveBeenCalledWith('slow');
        });

        it('forgets one failure after a good sentence', async () => {
            const { source, fail, make, onGiveUp } = setup({ ready: false });
            source.start(job({ settleMs: 0 }), listen());
            await fail('alpha beta gamma', new SpeechError('failed', 'down'));
            const good = listen();
            source.start(job({ text: 'alpha beta gamma delta', words: 4, settleMs: 0 }), good);
            await make('alpha beta gamma delta', 1);
            await wait(5000);
            expect(good.onFinish).toHaveBeenCalledTimes(1);
            source.start(job({ settleMs: 0 }), listen());
            await fail('alpha beta gamma', new SpeechError('failed', 'down'));
            expect(onGiveUp).not.toHaveBeenCalled();
        });
    });

    it('has nothing to say for an empty sentence, and the next voice finishes it', async () => {
        const { source, sounds, clips } = setup();
        const l = listen();
        source.start(job({ text: '  ', words: 0, settleMs: 200 }), l);
        expect(sounds).toHaveLength(0);
        expect(clips.need).not.toHaveBeenCalled();
        await wait(300);
        expect(l.onFinish).toHaveBeenCalledTimes(1);
    });
});
