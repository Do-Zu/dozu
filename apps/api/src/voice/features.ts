/**
 * Whisper's audio features: 80 log-mel bands over 3000 frames of 10 ms, from 16 kHz mono samples. Ported from the test
 * kit of issue #185. Part of the voice worker, so no `@/` imports.
 */
export const SAMPLE_RATE = 16000;
/** Whisper reads exactly this much at a time; shorter audio is padded. */
export const WINDOW_SAMPLES = 30 * SAMPLE_RATE;
export const N_MELS = 80;
export const N_FRAMES = 3000;

const N_FFT = 400;
const HOP = 160;
const BINS = N_FFT / 2 + 1;

// Slaney mel scale with area normalisation, as Whisper's filters are built.
const melToHz = (m: number) => (m < 15 ? (200 / 3) * m : 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15)));
const hzToMel = (h: number) => (h < 1000 ? (3 * h) / 200 : 15 + (27 * Math.log(h / 1000)) / Math.log(6.4));

const points = Array.from({ length: N_MELS + 2 }, (_, i) => melToHz((hzToMel(SAMPLE_RATE / 2) * i) / (N_MELS + 1)));
/** Each filter as its first bin and the weights from there: most bins of a filter are zero. */
const filters = Array.from({ length: N_MELS }, (_, m) => {
    const [lo, mid, hi] = points.slice(m, m + 3);
    const all = Array.from({ length: BINS }, (_, k) => {
        const hz = (k * SAMPLE_RATE) / N_FFT;
        return Math.max(0, Math.min((hz - lo) / (mid - lo), (hi - hz) / (hi - mid))) * (2 / (hi - lo));
    });
    const first = Math.max(0, all.findIndex(w => w > 0));
    let last = first;
    for (let k = first; k < BINS; k++) if (all[k] > 0) last = k;
    return { first, weights: Float64Array.from(all.slice(first, last + 1)) };
});

const hann = Float64Array.from({ length: N_FFT }, (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N_FFT));
const COS = Float64Array.from({ length: N_FFT }, (_, n) => Math.cos((2 * Math.PI * n) / N_FFT));
const SIN = Float64Array.from({ length: N_FFT }, (_, n) => Math.sin((2 * Math.PI * n) / N_FFT));

/** Features `[N_MELS, N_FRAMES]`, row by row, of up to 30 s of audio (the rest is ignored). */
export function logMel(samples: Float32Array): Float32Array {
    const used = Math.min(samples.length, WINDOW_SAMPLES);
    const audio = new Float64Array(WINDOW_SAMPLES + N_FFT);
    audio.set(samples.subarray(0, used), N_FFT / 2);
    for (let i = 1; i <= N_FFT / 2; i++) audio[N_FFT / 2 - i] = samples[i] ?? 0; // reflect padding

    // a frame of pure silence is log10(1e-10); frames past the audio are left at that without computing them
    const mel = new Float32Array(N_MELS * N_FRAMES).fill(-10);
    const frame = new Float64Array(N_FFT);
    const power = new Float64Array(BINS);
    let max = -10;
    for (let t = 0; t < N_FRAMES && t * HOP <= used + N_FFT; t++) {
        for (let n = 0; n < N_FFT; n++) frame[n] = audio[t * HOP + n] * hann[n];
        for (let k = 0; k < BINS; k++) {
            let re = 0;
            let im = 0;
            for (let n = 0, p = 0; n < N_FFT; n++) {
                re += frame[n] * COS[p];
                im += frame[n] * SIN[p];
                p += k;
                if (p >= N_FFT) p -= N_FFT;
            }
            power[k] = re * re + im * im;
        }
        for (let m = 0; m < N_MELS; m++) {
            const { first, weights } = filters[m];
            let sum = 0;
            for (let k = 0; k < weights.length; k++) sum += weights[k] * power[first + k];
            const v = Math.log10(Math.max(sum, 1e-10));
            mel[m * N_FRAMES + t] = v;
            if (v > max) max = v;
        }
    }
    for (let i = 0; i < mel.length; i++) mel[i] = (Math.max(mel[i], max - 8) + 4) / 4;
    return mel;
}
