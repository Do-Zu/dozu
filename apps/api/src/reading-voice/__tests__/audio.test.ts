import { CHUNK_GAP_SECONDS, cutSilence, finishSpeech, joinChunks, levelLoudness, speechRms, TARGET_RMS, toWav } from '../audio';

const RATE = 44100;
const DB = (x: number) => 20 * Math.log10(x);
const fromDb = (db: number) => 10 ** (db / 20);

const tone = (seconds: number, peak: number, hz = 220) =>
    Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => peak * Math.sin((2 * Math.PI * hz * i) / RATE));
const quiet = (seconds: number) => new Float32Array(Math.round(seconds * RATE));
const concat = (...parts: Float32Array[]) => {
    const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) (out.set(p, at), (at += p.length));
    return out;
};
const rms = (s: Float32Array) => Math.sqrt(s.reduce((sum, x) => sum + x * x, 0) / s.length);
const seconds = (s: Float32Array) => s.length / RATE;
const peakOf = (s: Float32Array) => s.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

describe('cutting silence at both ends', () => {
    it('leaves about 40 ms each side of the sound', () => {
        const out = cutSilence(concat(quiet(0.5), tone(1, 0.3), quiet(0.7)), RATE);
        expect(seconds(out)).toBeGreaterThan(1 + 0.08 - 0.001);
        expect(seconds(out)).toBeLessThan(1 + 0.08 + 0.041);
        // the sound itself is all there
        expect(peakOf(out)).toBeCloseTo(0.3, 2);
    });

    it('keeps what is quiet in the middle', () => {
        const out = cutSilence(concat(quiet(0.3), tone(0.5, 0.3), quiet(0.4), tone(0.5, 0.3), quiet(0.3)), RATE);
        expect(seconds(out)).toBeGreaterThan(1.4 + 0.08 - 0.001);
    });

    it('takes a sound under -48 dBFS for silence and one well above it for sound', () => {
        // a sine of peak p has an RMS of p / sqrt(2): 20 ms frames are judged by RMS
        const hushed = tone(1, fromDb(-54) * Math.SQRT2);
        expect(cutSilence(hushed, RATE)).toHaveLength(0);
        const audible = tone(1, fromDb(-40) * Math.SQRT2);
        expect(seconds(cutSilence(audible, RATE))).toBeGreaterThan(0.95);
    });

    it('leaves short input that is all sound alone, and returns nothing for all silence', () => {
        expect(cutSilence(tone(0.01, 0.3), RATE)).toHaveLength(Math.round(0.01 * RATE));
        expect(cutSilence(quiet(1), RATE)).toHaveLength(0);
        expect(cutSilence(new Float32Array(0), RATE)).toHaveLength(0);
    });
});

describe('levelling the loudness', () => {
    it.each([0.02, 0.1, 0.4, 0.9])('brings a sound with a peak of %s to the target level', peak => {
        const out = levelLoudness(tone(1, peak), RATE);
        expect(DB(speechRms(out, RATE))).toBeCloseTo(DB(TARGET_RMS), 0);
    });

    it('gives a quiet voice and a loud one the same loudness', () => {
        const a = levelLoudness(tone(1, 0.05), RATE);
        const b = levelLoudness(tone(1, 0.6, 330), RATE);
        expect(Math.abs(DB(rms(a)) - DB(rms(b)))).toBeLessThan(0.5);
    });

    it('measures the sound and not the pauses, so a sentence with long pauses is as loud as one without', () => {
        const steady = levelLoudness(tone(1, 0.2), RATE);
        const paused = levelLoudness(concat(tone(0.5, 0.2), quiet(1), tone(0.5, 0.2)), RATE);
        expect(Math.abs(DB(speechRms(steady, RATE)) - DB(speechRms(paused, RATE)))).toBeLessThan(0.5);
    });

    it('never clips, however peaky the sound is, and does not flip or reorder what it softens', () => {
        const peaky = tone(1, 0.05);
        for (let i = 0; i < peaky.length; i += 4410) peaky[i] = i % 8820 === 0 ? 0.9 : -0.9;
        const out = levelLoudness(peaky, RATE);
        expect(peakOf(out)).toBeLessThan(1);
        for (let i = 0; i < peaky.length; i += 4410) expect(Math.sign(out[i])).toBe(Math.sign(peaky[i]));
        // louder in, louder out
        expect(Math.abs(out[0])).toBeGreaterThan(Math.abs(out[1]));
    });

    it('is the identity on a sound it does not need to limit, apart from the gain', () => {
        const input = tone(1, 0.05);
        const out = levelLoudness(input, RATE);
        const gain = out[1000] / input[1000];
        for (const i of [10, 5000, 20000]) expect(out[i] / input[i]).toBeCloseTo(gain, 5);
    });

    it('leaves silence and nothing alone', () => {
        expect(levelLoudness(quiet(1), RATE).every(x => x === 0)).toBe(true);
        expect(levelLoudness(new Float32Array(0), RATE)).toHaveLength(0);
    });
});

describe('putting pieces together', () => {
    it('leaves 0.3 s of silence between pieces and none at the ends', () => {
        const a = tone(0.5, 0.2);
        const b = tone(0.25, 0.2);
        const out = joinChunks([a, b], RATE);
        expect(out).toHaveLength(a.length + Math.round(CHUNK_GAP_SECONDS * RATE) + b.length);
        expect(out[a.length + 10]).toBe(0);
        expect(joinChunks([a], RATE)).toHaveLength(a.length);
        expect(joinChunks([], RATE)).toHaveLength(0);
    });

    it('finishes a sentence: joined, cut at both ends, levelled, and never clipped', () => {
        const out = finishSpeech([concat(quiet(0.3), tone(0.5, 0.05), quiet(0.2)), concat(quiet(0.1), tone(0.5, 0.05), quiet(0.3))], RATE);
        // 0.5 + gap + 0.5, with about 40 ms kept at each of the four ends
        expect(seconds(out)).toBeGreaterThan(1.3 + 0.16 - 0.001);
        expect(seconds(out)).toBeLessThan(1.3 + 0.16 + 0.041);
        expect(DB(speechRms(out, RATE))).toBeCloseTo(DB(TARGET_RMS), 0);
        expect(peakOf(out)).toBeLessThan(1);
    });

    it('makes a short silence of nothing at all, so what is played always has a length', () => {
        expect(seconds(finishSpeech([], RATE))).toBeCloseTo(0.1, 2);
        expect(seconds(finishSpeech([quiet(1)], RATE))).toBeCloseTo(0.1, 2);
    });
});

describe('a WAV file in memory', () => {
    it('is 16-bit mono PCM at the rate of the sound, with the length of the data in its header', () => {
        const wav = toWav(Float32Array.of(0, 0.25, -0.25, 1, -1, 2, -2), RATE);
        expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
        expect(wav.toString('ascii', 8, 16)).toBe('WAVEfmt ');
        expect(wav.readUInt16LE(20)).toBe(1);
        expect(wav.readUInt16LE(22)).toBe(1);
        expect(wav.readUInt32LE(24)).toBe(RATE);
        expect(wav.readUInt32LE(28)).toBe(RATE * 2);
        expect(wav.readUInt16LE(34)).toBe(16);
        expect(wav.toString('ascii', 36, 40)).toBe('data');
        expect(wav.readUInt32LE(40)).toBe(14);
        expect(wav.readUInt32LE(4)).toBe(36 + 14);
        expect(wav).toHaveLength(44 + 14);
        const samples = Array.from({ length: 7 }, (_, i) => wav.readInt16LE(44 + i * 2));
        expect(samples).toEqual([0, 8192, -8192, 32767, -32767, 32767, -32767]);
    });
});
