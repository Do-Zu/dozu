/**
 * What happens to a recording before the model sees it: the silence check and the cut into windows. Part of the voice
 * worker, so no `@/` imports.
 */
import { SAMPLE_RATE, WINDOW_SAMPLES } from './features';

/** The longest recording the box takes (the recorder stops at 1:00; a little is allowed for the last chunk). */
export const MAX_SECONDS = 62;

const FRAME = (SAMPLE_RATE * 30) / 1000;
/** About -48 dBFS: below this a frame is room noise, not a voice. */
export const SPEECH_RMS = 0.004;
/** At least this much audio above the noise, or nothing was said (0.3 s). */
const MIN_SPEECH_FRAMES = 10;
/** Speech rises and falls; a fan or a hum does not. A steady sound this loud is still let through. */
const MIN_RANGE = 2;
const LOUD_RMS = 0.05;

/** 16-bit little-endian PCM to samples in [-1, 1). */
export function pcm16ToSamples(bytes: Uint8Array): Float32Array {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const out = new Float32Array(bytes.byteLength >> 1);
    for (let i = 0; i < out.length; i++) out[i] = view.getInt16(2 * i, true) / 32768;
    return out;
}

function frameLevels(samples: Float32Array): number[] {
    const levels: number[] = [];
    for (let at = 0; at + FRAME <= samples.length; at += FRAME) {
        let mean = 0;
        for (let i = at; i < at + FRAME; i++) mean += samples[i];
        mean /= FRAME; // a microphone with a constant offset is not loud
        let sum = 0;
        for (let i = at; i < at + FRAME; i++) sum += (samples[i] - mean) ** 2;
        levels.push(Math.sqrt(sum / FRAME));
    }
    return levels;
}

/**
 * Whether there is anything that could be speech. On silent audio Whisper invents text, so audio that fails this is
 * answered with "nothing heard" and never reaches the model.
 */
export function hasSpeech(samples: Float32Array): boolean {
    const levels = frameLevels(samples);
    if (levels.filter(level => level >= SPEECH_RMS).length < MIN_SPEECH_FRAMES) return false;
    const sorted = [...levels].sort((a, b) => a - b);
    const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
    const high = at(0.95);
    return high >= LOUD_RMS || high >= MIN_RANGE * at(0.1);
}

/** Cuts a long recording into windows the model can read, each at the quietest point of its last 8 s. */
export function splitWindows(samples: Float32Array): Float32Array[] {
    const windows: Float32Array[] = [];
    let start = 0;
    while (samples.length - start > WINDOW_SAMPLES) {
        const from = start + WINDOW_SAMPLES - 8 * SAMPLE_RATE;
        const levels = frameLevels(samples.subarray(from, start + WINDOW_SAMPLES));
        let quietest = levels.length - 1;
        for (let i = levels.length - 1; i >= 0; i--) if (levels[i] < levels[quietest]) quietest = i;
        const cut = from + quietest * FRAME + FRAME / 2;
        windows.push(samples.subarray(start, cut));
        start = cut;
    }
    windows.push(samples.subarray(start));
    return windows;
}
