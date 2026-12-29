import { hasSpeech, pcm16ToSamples, splitWindows } from '../audio';
import { greedyDecode, loopCut } from '../decode';
import { logMel, N_FRAMES, N_MELS, SAMPLE_RATE, WINDOW_SAMPLES } from '../features';
import { createTextDecoder } from '../tokens';

const seconds = (n: number, at: (t: number) => number) => Float32Array.from({ length: Math.round(n * SAMPLE_RATE) }, (_, i) => at(i / SAMPLE_RATE));
const tone = (hz: number, level: number) => (t: number) => level * Math.sin(2 * Math.PI * hz * t);
/** Bursts of a tone with quiet between them, as syllables are. */
const speechLike = (level: number) => (t: number) => (t % 0.4 < 0.25 ? tone(300, level)(t) : tone(300, level / 40)(t));
/** A fixed pseudo-random noise, so the test never changes. */
const noise = (level: number) => {
    let x = 1;
    return () => {
        x = (x * 48271) % 2147483647;
        return level * ((x / 2147483647) * 2 - 1);
    };
};

describe('log-mel features', () => {
    it('has 80 bands over 3000 frames and puts a 1 kHz tone in the band for 1 kHz', () => {
        const mel = logMel(seconds(1, tone(1000, 0.5)));
        expect(mel).toHaveLength(N_MELS * N_FRAMES);
        const column = Array.from({ length: N_MELS }, (_, m) => mel[m * N_FRAMES + 50]);
        const peak = column.indexOf(Math.max(...column));
        expect(peak).toBeGreaterThanOrEqual(24);
        expect(peak).toBeLessThanOrEqual(28);
    });

    it('scales to the loudest value: nothing is above 1 more than 2 over the floor', () => {
        const mel = logMel(seconds(1, tone(440, 0.8)));
        let max = -Infinity;
        let min = Infinity;
        for (const v of mel) {
            max = Math.max(max, v);
            min = Math.min(min, v);
        }
        expect(max - min).toBeCloseTo(2, 5);
    });
});

describe('the silence check', () => {
    it.each([
        ['digital silence', () => 0],
        ['room noise', noise(0.003)],
        ['a steady hum', tone(100, 0.02)],
        ['a constant offset', () => 0.3],
    ])('hears nothing in %s', (_name, at) => {
        expect(hasSpeech(seconds(3, at))).toBe(false);
    });

    it('hears nothing in a single click, and nothing in an empty or tiny recording', () => {
        expect(hasSpeech(seconds(3, t => (t > 1 && t < 1.05 ? 0.5 : 0)))).toBe(false);
        expect(hasSpeech(new Float32Array(0))).toBe(false);
        expect(hasSpeech(seconds(0.1, tone(300, 0.3)))).toBe(false);
    });

    it('hears speech, loud or quiet, and a loud steady sound', () => {
        expect(hasSpeech(seconds(3, speechLike(0.2)))).toBe(true);
        expect(hasSpeech(seconds(3, speechLike(0.012)))).toBe(true);
        expect(hasSpeech(seconds(3, tone(300, 0.3)))).toBe(true);
    });
});

describe('splitting a long recording', () => {
    it('leaves up to 30 s as one window', () => {
        expect(splitWindows(new Float32Array(WINDOW_SAMPLES))).toHaveLength(1);
    });

    it('cuts 60 s at a quiet place and loses no sample', () => {
        const audio = seconds(60, t => (t > 26 && t < 26.5 ? 0 : tone(300, 0.3)(t)));
        const windows = splitWindows(audio);
        expect(windows.every(w => w.length <= WINDOW_SAMPLES)).toBe(true);
        expect(windows.reduce((sum, w) => sum + w.length, 0)).toBe(audio.length);
        expect(windows[0].length / SAMPLE_RATE).toBeGreaterThan(26);
        expect(windows[0].length / SAMPLE_RATE).toBeLessThan(26.5);
    });
});

describe('PCM and text', () => {
    it('reads 16-bit little-endian samples, also at an odd offset in a buffer', () => {
        const bytes = Buffer.from([9, 0, 0, 0, 0x80, 0xff, 0x7f]).subarray(1);
        expect(Array.from(pcm16ToSamples(bytes))).toEqual([0, -1, 32767 / 32768]);
    });

    it('joins the bytes of a letter that spans two tokens before reading them', () => {
        // "ề" is E1 BB 81: in GPT-2's alphabet "á", "»" and the stand-in for 0x81
        const table = createTextDecoder({ 'á»': 0, 'ģ': 1, Ġa: 2 });
        expect(table([0, 1, 2])).toBe('ề a');
        expect(table([2, 0])).toBe('a');
    });
});

describe('the repetition guard', () => {
    it('leaves ordinary text alone, repeated words included', () => {
        expect(loopCut([1, 2, 3, 4, 5])).toBeNull();
        expect(loopCut([7, 7, 7, 7])).toBeNull();
        expect(loopCut([1, 2, 3, 1, 2, 3])).toBeNull();
    });

    it('keeps one copy of a repeated word or phrase', () => {
        expect(loopCut([9, 7, 7, 7, 7, 7])).toBe(2);
        expect(loopCut([9, 1, 2, 3, 1, 2, 3, 1, 2, 3])).toBe(4);
        // caught in the middle of the fourth copy
        expect(loopCut([1, 2, 3, 1, 2, 3, 1, 2, 3, 1])).toBe(3);
    });

    const EOS = 10;
    const decode = (script: number[], extra: Partial<Parameters<typeof greedyDecode>[0]> = {}) => {
        let i = 0;
        return greedyDecode({
            prompt: [100],
            eos: EOS,
            suppress: new Set([9]),
            beginSuppress: new Set([8]),
            maxTokens: 100,
            step: async () => {
                const logits = new Array(EOS + 2).fill(0);
                logits[9] = 50; // suppressed
                logits[EOS + 1] = 90; // a mark above the end token
                if (i === 0) {
                    logits[8] = 40; // not allowed first
                    logits[EOS] = 30;
                }
                logits[script[i++ % script.length]] = 20;
                return logits;
            },
            ...extra,
        });
    };

    it('stops at the end token and never takes a suppressed id', async () => {
        await expect(decode([1, 2, EOS])).resolves.toEqual({ tokens: [1, 2], looped: false });
    });

    it('stops a loop long before the token limit', async () => {
        await expect(decode([1, 2, 3])).resolves.toEqual({ tokens: [1, 2, 3], looped: true });
    });

    it('stops at the limit and when cancelled', async () => {
        const counting = [0, 1, 2, 3, 4, 5, 6, 7, 1, 0];
        await expect(decode(counting, { maxTokens: 4 })).resolves.toMatchObject({ tokens: [0, 1, 2, 3] });
        await expect(decode(counting, { cancelled: () => true })).resolves.toMatchObject({ tokens: [] });
    });
});
