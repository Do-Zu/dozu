import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wordsOf } from '../engine';
import { START_MS, STALL_MS, createVoiceSource, wordStarts, wordsStartedAt, type Utterance } from '../voiceSource';
import { WORD_MS, type WordJob } from '../wordSource';

const VOICE = { name: 'Zira', lang: 'en-US', localService: true, default: true };

class FakeUtterance implements Utterance {
    voice: unknown = null;
    lang = '';
    rate = 1;
    onstart: Utterance['onstart'] = null;
    onboundary: Utterance['onboundary'] = null;
    onend: Utterance['onend'] = null;
    onerror: Utterance['onerror'] = null;
    constructor(public text: string) {}
    /** What the engine does. */
    start() {
        this.onstart?.({});
    }
    word(charIndex: number, name = 'word') {
        this.onboundary?.({ name, charIndex });
    }
    end() {
        this.onend?.({});
    }
    fail(error: string) {
        this.onerror?.({ error });
    }
}

const setup = () => {
    const spoken: FakeUtterance[] = [];
    const synth = { speaking: false, pending: false, cancels: 0, speak: (u: FakeUtterance) => void spoken.push(u), cancel: vi.fn(() => void (synth.cancels += 1)) };
    const source = createVoiceSource({ synth, voice: VOICE, make: (text) => new FakeUtterance(text) });
    return { spoken, synth, source };
};

const job = (extra: Partial<WordJob> = {}): WordJob => ({ text: 'alpha beta gamma', words: 3, from: 0, settleMs: 1000, rate: 1, instant: false, ...extra });

const listen = () => {
    const shown: number[] = [];
    return { shown, onWords: (n: number) => shown.push(n), onFinish: vi.fn(), onFallback: vi.fn() };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('turning a character position into words shown', () => {
    const count = (text: string, charIndex: number) => wordsStartedAt(wordStarts(text), charIndex);

    it('finds the words the same way wordsOf does', () => {
        for (const text of ['  Một  ít\tở lại \n', 'Hello, world! It’s fine.', 'a — b', '', '   ', 'no no no', 'T-cell (killer) "x"']) {
            expect(wordStarts(text)).toHaveLength(wordsOf(text).length);
        }
    });

    it('counts the words that have started, with punctuation', () => {
        const text = 'Hello, world! It’s fine.';
        expect(wordStarts(text)).toEqual([0, 7, 14, 19]);
        expect([0, 1, 7, 13, 14, 19, 23].map((i) => count(text, i))).toEqual([1, 1, 2, 2, 3, 4, 4]);
    });

    it('counts a repeated word by its place, not by its letters', () => {
        expect([0, 3, 6].map((i) => count('no no no', i))).toEqual([1, 2, 3]);
    });

    it('works with Vietnamese, where one letter is several code units in some forms', () => {
        const text = 'Cơ thể nhớ lại';
        expect([0, 3, 8, 12].map((i) => count(text, i))).toEqual([1, 2, 3, 4]);
        const decomposed = 'Cơ thể'.normalize('NFD') + ' nhớ';
        expect(wordStarts(decomposed)).toHaveLength(3);
    });

    it('is safe with a position before the text or far past it', () => {
        expect(count('a b', -5)).toBe(0);
        expect(count('a b', 999)).toBe(2);
        expect(count('', 0)).toBe(0);
    });
});

describe('the voice source', () => {
    it('reads the sentence with the chosen voice, at the speed asked, and shows words as the voice says them', () => {
        const { spoken, source } = setup();
        const l = listen();
        source.start(job({ rate: 1.25 }), l);
        expect(spoken).toHaveLength(1);
        const u = spoken[0];
        expect(u.text).toBe('alpha beta gamma');
        expect(u.voice).toBe(VOICE);
        expect(u.lang).toBe('en-US');
        expect(u.rate).toBe(1.25);
        expect(l.shown).toEqual([0]);
        vi.advanceTimersByTime(150);
        u.start();
        u.word(0);
        u.word(6);
        u.word(11);
        expect(l.shown).toEqual([0, 1, 2, 3]);
    });

    it('keeps the speed in the range of the speed button', () => {
        const { spoken, source } = setup();
        source.start(job({ rate: 3 }), listen());
        source.start(job({ rate: 0.1 }), listen());
        expect(spoken.map((u) => u.rate)).toEqual([1.5, 0.75]);
    });

    it('ignores sentence boundaries and positions that are not numbers', () => {
        const { spoken, source } = setup();
        const l = listen();
        source.start(job(), l);
        spoken[0].start();
        spoken[0].word(11, 'sentence');
        spoken[0].word(Number.NaN);
        expect(l.shown).toEqual([0]);
    });

    it('never takes a word back or shows more words than there are', () => {
        const { spoken, source } = setup();
        const l = listen();
        source.start(job(), l);
        spoken[0].start();
        spoken[0].word(6);
        spoken[0].word(0);
        spoken[0].word(500);
        expect(l.shown).toEqual([0, 2, 3]);
    });

    it('starts again at the word it was saying, not at the start of the sentence', () => {
        const { spoken, source } = setup();
        const l = listen();
        source.start(job({ text: 'alpha beta gamma delta', words: 4, from: 2 }), l);
        expect(spoken[0].text).toBe('beta gamma delta');
        expect(l.shown).toEqual([2]);
        spoken[0].start();
        spoken[0].word(0);
        expect(l.shown).toEqual([2]);
        spoken[0].word(5);
        spoken[0].word(11);
        expect(l.shown).toEqual([2, 3, 4]);
    });

    it('starts at the first word when none was shown', () => {
        const { spoken, source } = setup();
        source.start(job({ from: 0 }), listen());
        expect(spoken[0].text).toBe('alpha beta gamma');
    });

    it('starts again at the last word when everything was shown already', () => {
        const { spoken, source } = setup();
        source.start(job({ from: 3 }), listen());
        expect(spoken[0].text).toBe('gamma');
    });

    it('shows all the words at once with reduced motion, and the voice still reads the sentence', () => {
        const { spoken, source } = setup();
        const l = listen();
        source.start(job({ instant: true }), l);
        expect(l.shown).toEqual([3]);
        expect(spoken[0].text).toBe('alpha beta gamma');
        spoken[0].start();
        spoken[0].word(6);
        expect(l.shown).toEqual([3]);
    });

    describe('finishing', () => {
        it('waits for the voice to end when that is later than the board needs', () => {
            const { spoken, source } = setup();
            const l = listen();
            source.start(job(), l);
            const u = spoken[0];
            vi.advanceTimersByTime(150);
            u.start();
            u.word(0);
            vi.advanceTimersByTime(400);
            u.word(6);
            vi.advanceTimersByTime(400);
            u.word(11);
            // the board needs 1000 ms after the last word: until 1950
            vi.advanceTimersByTime(1100);
            expect(l.onFinish).not.toHaveBeenCalled();
            u.end();
            // the voice ended 1100 ms after the last word; the board's time was over already
            vi.advanceTimersByTime(0);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('waits for the board to settle when the voice ends sooner, without adding the settling time to the voice', () => {
            const { spoken, source } = setup();
            const l = listen();
            source.start(job({ settleMs: 3000 }), l);
            const u = spoken[0];
            u.start();
            u.word(0);
            u.word(6);
            u.word(11);
            vi.advanceTimersByTime(800);
            u.end();
            // 800 ms after the last word: 2200 ms of the 3000 are left, not 3000
            vi.advanceTimersByTime(2199);
            expect(l.onFinish).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('settles faster at a higher speed, as the timer does', () => {
            const { spoken, source } = setup();
            const l = listen();
            source.start(job({ settleMs: 3000, rate: 1.5 }), l);
            spoken[0].start();
            spoken[0].word(11);
            spoken[0].end();
            vi.advanceTimersByTime(1999);
            expect(l.onFinish).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('shows the words the voice did not report once it has ended', () => {
            const { spoken, source } = setup();
            const l = listen();
            source.start(job({ settleMs: 0 }), l);
            spoken[0].start();
            spoken[0].word(0);
            spoken[0].end();
            expect(l.shown).toEqual([0, 1, 3]);
            vi.advanceTimersByTime(0);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('finishes only once', () => {
            const { spoken, source } = setup();
            const l = listen();
            source.start(job({ settleMs: 0 }), l);
            spoken[0].start();
            vi.advanceTimersByTime(1000);
            spoken[0].end();
            spoken[0].end();
            vi.advanceTimersByTime(10000);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
            expect(l.onFallback).not.toHaveBeenCalled();
        });

        it('with reduced motion counts the settling time from the start, and waits for the voice', () => {
            const { spoken, source } = setup();
            const l = listen();
            source.start(job({ instant: true, settleMs: 500 }), l);
            spoken[0].start();
            vi.advanceTimersByTime(2000);
            expect(l.onFinish).not.toHaveBeenCalled();
            spoken[0].end();
            vi.advanceTimersByTime(0);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });
    });

    describe('starting again after the voice has said the whole sentence', () => {
        /** The voice says all three words and ends; `after` ms later the learner pauses. Returns what a new start sees. */
        const sayAll = (extra: Partial<WordJob> = {}, after = 800) => {
            const { spoken, synth, source } = setup();
            const l = listen();
            const running = source.start(job({ settleMs: 3000, ...extra }), l);
            spoken[0].start();
            spoken[0].word(0);
            spoken[0].word(6);
            spoken[0].word(11);
            vi.advanceTimersByTime(500);
            spoken[0].end();
            vi.advanceTimersByTime(after - 500);
            expect(l.onFinish).not.toHaveBeenCalled();
            running.stop();
            return { spoken, synth, source };
        };

        it('says nothing again and waits only for what is left of the board’s time', () => {
            const { spoken, source } = sayAll();
            const l = listen();
            source.start(job({ from: 3, settleMs: 3000 }), l);
            expect(spoken).toHaveLength(1);
            // 800 of the 3000 ms were spent after the last word
            vi.advanceTimersByTime(2199);
            expect(l.onFinish).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
            expect(l.onFallback).not.toHaveBeenCalled();
        });

        it('does not count the time of the pause as time the board has had', () => {
            const { spoken, source } = sayAll();
            vi.advanceTimersByTime(60000);
            const l = listen();
            source.start(job({ from: 3, settleMs: 3000 }), l);
            vi.advanceTimersByTime(2199);
            expect(l.onFinish).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
            expect(spoken).toHaveLength(1);
        });

        it('goes on counting over several pauses, and at another speed', () => {
            const { spoken, source } = sayAll();
            const second = source.start(job({ from: 3, settleMs: 3000 }), listen());
            vi.advanceTimersByTime(1000);
            second.stop();
            const l = listen();
            source.start(job({ from: 3, settleMs: 3000, rate: 1.5 }), l);
            // 1800 of 3000 spent: 1200 are left, which take 800 ms at 1.5 times the speed
            vi.advanceTimersByTime(799);
            expect(l.onFinish).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
            expect(spoken).toHaveLength(1);
        });

        it('says the last word again when it was cut off while being said', () => {
            const { spoken, source } = setup();
            const running = source.start(job(), listen());
            spoken[0].start();
            spoken[0].word(11);
            running.stop();
            source.start(job({ from: 3 }), listen());
            expect(spoken).toHaveLength(2);
            expect(spoken[1].text).toBe('gamma');
        });

        it('starts a sentence from the beginning afresh, though it was told to its end before', () => {
            const { spoken, source } = sayAll();
            const l = listen();
            source.start(job({ from: 0, settleMs: 3000 }), l);
            expect(spoken).toHaveLength(2);
            expect(spoken[1].text).toBe('alpha beta gamma');
        });

        it('does not take what was said of another sentence for this one', () => {
            const { spoken, source } = sayAll();
            source.start(job({ text: 'delta epsilon zeta', from: 2, settleMs: 3000 }), listen());
            expect(spoken).toHaveLength(2);
            expect(spoken[1].text).toBe('epsilon zeta');
        });
    });

    describe('with reduced motion all words are shown, so the voice has to remember where it got to', () => {
        it('goes on at the word being said after a pause, not at the last word', () => {
            const { spoken, source } = setup();
            const running = source.start(job({ instant: true, from: 0 }), listen());
            spoken[0].start();
            spoken[0].word(0);
            spoken[0].word(6);
            running.stop();
            // the page shows all 3 words: `from` is 3, the voice was at the second
            source.start(job({ instant: true, from: 3 }), listen());
            expect(spoken[1].text).toBe('beta gamma');
        });

        it('goes on from the new place the second time, and the third', () => {
            const { spoken, source } = setup();
            source.start(job({ instant: true }), listen()).stop();
            expect(spoken).toHaveLength(1);
            const second = source.start(job({ instant: true, from: 3 }), listen());
            expect(spoken[1].text).toBe('alpha beta gamma');
            spoken[1].start();
            spoken[1].word(0);
            spoken[1].word(6);
            spoken[1].word(11);
            second.stop();
            source.start(job({ instant: true, from: 3, rate: 1.25 }), listen());
            expect(spoken[2].text).toBe('gamma');
            expect(spoken[2].rate).toBe(1.25);
        });

        it('counts the positions of the words said after a restart from the place it restarted at', () => {
            const { spoken, source } = setup();
            source.start(job({ instant: true }), listen());
            spoken[0].start();
            spoken[0].word(6);
            source.start(job({ instant: true, from: 3 }), listen());
            expect(spoken[1].text).toBe('beta gamma');
            spoken[1].start();
            // `gamma` is at 5 in the text that was spoken
            spoken[1].word(5);
            source.start(job({ instant: true, from: 3 }), listen());
            expect(spoken[2].text).toBe('gamma');
        });

        it('says it from its beginning when it is started from its beginning', () => {
            const { spoken, source } = setup();
            source.start(job({ instant: true }), listen());
            spoken[0].start();
            spoken[0].word(11);
            source.start(job({ instant: true, from: 0 }), listen());
            expect(spoken[1].text).toBe('alpha beta gamma');
        });

        it('shows all the words, and finishes by the board’s time after a restart', () => {
            const { spoken, source } = setup();
            const first = source.start(job({ instant: true, settleMs: 1000 }), listen());
            spoken[0].start();
            spoken[0].word(6);
            vi.advanceTimersByTime(400);
            first.stop();
            const l = listen();
            source.start(job({ instant: true, from: 3, settleMs: 1000 }), l);
            expect(l.shown).toEqual([3]);
            spoken[1].start();
            spoken[1].word(5);
            spoken[1].word(10);
            vi.advanceTimersByTime(1000);
            spoken[1].end();
            expect(l.onFinish).toHaveBeenCalledTimes(1);
            expect(l.shown).toEqual([3]);
        });

        it('goes on from the word shown when more than the voice got to is shown (the timer went on while muted)', () => {
            const { spoken, source } = setup();
            source.start(job({ from: 0 }), listen());
            spoken[0].start();
            spoken[0].word(0);
            source.start(job({ from: 3 }), listen());
            expect(spoken[1].text).toBe('gamma');
        });
    });

    describe('stopping', () => {
        it('stops the sound at once and reports nothing afterwards', () => {
            const { spoken, synth, source } = setup();
            const l = listen();
            const running = source.start(job(), l);
            spoken[0].start();
            spoken[0].word(0);
            running.stop();
            expect(synth.cancel).toHaveBeenCalledTimes(1);
            spoken[0].word(6);
            spoken[0].end();
            spoken[0].fail('canceled');
            vi.advanceTimersByTime(60000);
            expect(l.shown).toEqual([0, 1]);
            expect(l.onFinish).not.toHaveBeenCalled();
            expect(l.onFallback).not.toHaveBeenCalled();
        });

        it('ignores what an old, stopped utterance says once a new one is speaking', () => {
            const { spoken, source } = setup();
            const first = listen();
            const second = listen();
            const running = source.start(job(), first);
            spoken[0].start();
            running.stop();
            source.start(job({ text: 'delta epsilon', words: 2 }), second);
            spoken[0].fail('interrupted');
            spoken[0].end();
            spoken[0].word(6);
            expect(second.shown).toEqual([0]);
            expect(second.onFinish).not.toHaveBeenCalled();
            spoken[1].start();
            spoken[1].word(6);
            expect(second.shown).toEqual([0, 2]);
        });

        it('does not cancel a voice that has already ended', () => {
            const { spoken, synth, source } = setup();
            const running = source.start(job({ settleMs: 0 }), listen());
            spoken[0].start();
            vi.advanceTimersByTime(1000);
            spoken[0].end();
            running.stop();
            expect(synth.cancel).not.toHaveBeenCalled();
        });

        it('stops the timer that took over as well', () => {
            const { spoken, source } = setup();
            const l = listen();
            const running = source.start(job(), l);
            vi.advanceTimersByTime(START_MS);
            expect(l.onFallback).toHaveBeenCalledTimes(1);
            running.stop();
            vi.advanceTimersByTime(60000);
            expect(l.onFinish).not.toHaveBeenCalled();
            expect(spoken).toHaveLength(1);
        });
    });

    describe('when the voice lets the sentence down, the timer goes on from the same word', () => {
        it('has not started in time', () => {
            const { spoken, synth, source } = setup();
            const l = listen();
            source.start(job({ settleMs: 300 }), l);
            vi.advanceTimersByTime(START_MS - 1);
            expect(l.onFallback).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);
            expect(l.onFallback).toHaveBeenCalledTimes(1);
            expect(synth.cancel).toHaveBeenCalledTimes(1);
            expect(l.shown).toEqual([0, 0]);
            vi.advanceTimersByTime(WORD_MS * 3 + 350);
            expect(l.shown.at(-1)).toBe(3);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
            // a late event of the cancelled voice does nothing
            spoken[0].start();
            spoken[0].end();
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('fails to speak', () => {
            const { spoken, source } = setup();
            const l = listen();
            source.start(job({ text: 'alpha beta gamma delta', words: 4, settleMs: 100 }), l);
            spoken[0].start();
            spoken[0].word(0);
            spoken[0].word(6);
            spoken[0].fail('synthesis-failed');
            expect(l.onFallback).toHaveBeenCalledTimes(1);
            expect(l.shown).toEqual([0, 1, 2, 2]);
            vi.advanceTimersByTime(WORD_MS + 40);
            expect(l.shown).toEqual([0, 1, 2, 2, 3]);
            vi.advanceTimersByTime(WORD_MS + 200);
            expect(l.shown.at(-1)).toBe(4);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('throws when asked to speak', () => {
            const synth = {
                speak: () => {
                    throw new Error('no engine');
                },
                cancel: vi.fn(),
            };
            const source = createVoiceSource({ synth, voice: VOICE, make: (text) => new FakeUtterance(text) });
            const l = listen();
            source.start(job({ settleMs: 100 }), l);
            expect(l.onFallback).toHaveBeenCalledTimes(1);
            vi.advanceTimersByTime(WORD_MS * 3 + 150);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('stops reporting halfway', () => {
            const { spoken, source } = setup();
            const l = listen();
            source.start(job({ settleMs: 100 }), l);
            spoken[0].start();
            spoken[0].word(0);
            spoken[0].word(6);
            vi.advanceTimersByTime(STALL_MS - 1);
            expect(l.onFallback).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);
            expect(l.onFallback).toHaveBeenCalledTimes(1);
            // from the same word: the third is next, a word's time later
            expect(l.shown).toEqual([0, 1, 2, 2]);
            vi.advanceTimersByTime(WORD_MS + 100);
            expect(l.shown.at(-1)).toBe(3);
            vi.advanceTimersByTime(100);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('keeps waiting while words keep coming, however long the sentence is', () => {
            const { spoken, source } = setup();
            const l = listen();
            source.start(job({ text: 'a b c d e f g h', words: 8 }), l);
            spoken[0].start();
            for (let i = 0; i < 8; i++) {
                vi.advanceTimersByTime(STALL_MS - 100);
                spoken[0].word(i * 2);
            }
            expect(l.onFallback).not.toHaveBeenCalled();
        });

        it('never sends the end, and counts the board’s time from the last word, not again from the failure', () => {
            const { spoken, source } = setup();
            const l = listen();
            source.start(job({ settleMs: 5000 }), l);
            spoken[0].start();
            spoken[0].word(11);
            vi.advanceTimersByTime(STALL_MS);
            expect(l.onFallback).toHaveBeenCalledTimes(1);
            // 5000 ms were asked for after the last word, and 3000 have passed
            vi.advanceTimersByTime(1999);
            expect(l.onFinish).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('ends at once, having said nothing', () => {
            const { spoken, synth, source } = setup();
            const l = listen();
            source.start(job({ settleMs: 100 }), l);
            spoken[0].start();
            vi.advanceTimersByTime(12);
            spoken[0].end();
            expect(l.onFallback).toHaveBeenCalledTimes(1);
            expect(synth.cancel).not.toHaveBeenCalled();
            expect(l.shown).toEqual([0, 0]);
            vi.advanceTimersByTime(WORD_MS * 3 + 150);
            expect(l.shown.at(-1)).toBe(3);
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('is interrupted from outside, and then goes quiet', () => {
            const { spoken, source } = setup();
            const l = listen();
            source.start(job(), l);
            spoken[0].start();
            spoken[0].word(0);
            // another page cancels the speech: an error that is no failure of ours, and nothing more comes
            spoken[0].fail('interrupted');
            expect(l.onFallback).not.toHaveBeenCalled();
            vi.advanceTimersByTime(STALL_MS);
            expect(l.onFallback).toHaveBeenCalledTimes(1);
        });

        it('stops asking a voice that has failed twice in a row, until the voice is turned on again or the next step', () => {
            const { spoken, source } = setup();
            for (let i = 0; i < 2; i++) {
                const l = listen();
                source.start(job({ settleMs: 0 }), l);
                spoken.at(-1)?.fail('synthesis-failed');
            }
            const third = listen();
            source.start(job({ settleMs: 0 }), third);
            expect(spoken).toHaveLength(2);
            expect(third.onFallback).toHaveBeenCalledTimes(1);
            vi.advanceTimersByTime(WORD_MS * 3 + 10);
            expect(third.onFinish).toHaveBeenCalledTimes(1);
        });

        it('tries the voice again when asked to, after it gave up', () => {
            const { spoken, source } = setup();
            for (let i = 0; i < 2; i++) {
                source.start(job({ settleMs: 0 }), listen());
                spoken.at(-1)?.fail('synthesis-failed');
            }
            source.start(job({ settleMs: 0 }), listen());
            expect(spoken).toHaveLength(2);
            source.retry();
            const l = listen();
            source.start(job({ settleMs: 0 }), l);
            expect(spoken).toHaveLength(3);
            expect(l.onFallback).not.toHaveBeenCalled();
            spoken[2].start();
            vi.advanceTimersByTime(1000);
            spoken[2].end();
            expect(l.onFinish).toHaveBeenCalledTimes(1);
        });

        it('gives up again when the voice lets down twice more after being asked to retry', () => {
            const { spoken, source } = setup();
            for (let i = 0; i < 2; i++) {
                source.start(job({ settleMs: 0 }), listen());
                spoken.at(-1)?.fail('synthesis-failed');
            }
            source.retry();
            for (let i = 0; i < 2; i++) {
                source.start(job({ settleMs: 0 }), listen());
                spoken.at(-1)?.fail('synthesis-failed');
            }
            source.start(job({ settleMs: 0 }), listen());
            expect(spoken).toHaveLength(4);
        });

        it('forgets one failure after a good sentence', () => {
            const { spoken, source } = setup();
            source.start(job({ settleMs: 0 }), listen());
            spoken[0].fail('synthesis-failed');
            const good = listen();
            source.start(job({ settleMs: 0 }), good);
            spoken[1].start();
            vi.advanceTimersByTime(1000);
            spoken[1].end();
            vi.advanceTimersByTime(0);
            expect(good.onFinish).toHaveBeenCalledTimes(1);
            source.start(job({ settleMs: 0 }), listen());
            spoken[2].fail('synthesis-failed');
            source.start(job({ settleMs: 0 }), listen());
            expect(spoken).toHaveLength(4);
        });
    });

    it('has nothing to say for an empty sentence, and the timer finishes it', () => {
        const { spoken, source } = setup();
        const l = listen();
        source.start(job({ text: '  ', words: 0, settleMs: 200 }), l);
        expect(spoken).toHaveLength(0);
        vi.advanceTimersByTime(300);
        expect(l.onFinish).toHaveBeenCalledTimes(1);
    });

    it('cancels a voice that is still speaking before it speaks', () => {
        const { synth, source } = setup();
        synth.speaking = true;
        source.start(job(), listen());
        expect(synth.cancel).toHaveBeenCalledTimes(1);
    });
});
