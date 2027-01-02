/**
 * What is done to the sound the model makes, before it is sent: pieces joined, silence cut at both ends, the loudness
 * made the same for every voice, and a WAV written in memory. The sound is never written to disk. No `@/` imports.
 */

/** Silence between two pieces of one request (the helper of the model uses the same). */
export const CHUNK_GAP_SECONDS = 0.3;
/** A frame this quiet (RMS) is silence: 20 ms frames, as in the listening checks of the plan. */
const FRAME_SECONDS = 0.02;
const SILENCE_RMS = 10 ** (-48 / 20);
/** What is left of the silence at each end, so a word never starts or stops abruptly. */
const KEEP_SECONDS = 0.04;
/** What a request that has nothing to say gets, because a sound with no length cannot be played. */
const EMPTY_SECONDS = 0.1;

/**
 * The loudness every voice is brought to: -21 dBFS over the speech. The four voices come out of the model between -25 and
 * -23 dBFS with peaks up to -4.4 dBFS (M2), so -20 would ask the soft limiter to work on about 1 sentence in 16; at -21 the
 * peaks measured stay below the knee.
 */
export const TARGET_RMS = 10 ** (-21 / 20);
/** Above the knee a level is bent towards the ceiling instead of clipping; the ceiling is never reached. */
const KNEE = 0.8;
const CEILING = 0.98;

const frameSize = (rate: number) => Math.max(1, Math.round(rate * FRAME_SECONDS));

/** RMS of samples[from, to). */
function rmsOf(samples: Float32Array, from: number, to: number): number {
    let sum = 0;
    for (let i = from; i < to; i++) sum += samples[i] * samples[i];
    return to > from ? Math.sqrt(sum / (to - from)) : 0;
}

/** Start and end (in samples) of the frames that are not silence; null when every frame is. */
function soundRange(samples: Float32Array, rate: number): [number, number] | null {
    const size = frameSize(rate);
    let first = -1;
    let last = -1;
    for (let at = 0; at < samples.length; at += size) {
        if (rmsOf(samples, at, Math.min(samples.length, at + size)) >= SILENCE_RMS) {
            if (first < 0) first = at;
            last = Math.min(samples.length, at + size);
        }
    }
    return first < 0 ? null : [first, last];
}

/** Cuts the silence at both ends, leaving about 40 ms. Silence in the middle stays. Nothing but silence gives nothing. */
export function cutSilence(samples: Float32Array, rate: number): Float32Array {
    const range = soundRange(samples, rate);
    if (!range) return new Float32Array(0);
    const keep = Math.round(rate * KEEP_SECONDS);
    return samples.slice(Math.max(0, range[0] - keep), Math.min(samples.length, range[1] + keep));
}

/** RMS over the frames that are not silence, so pauses do not make a sentence seem quiet. */
export function speechRms(samples: Float32Array, rate: number): number {
    const size = frameSize(rate);
    let sum = 0;
    let count = 0;
    for (let at = 0; at < samples.length; at += size) {
        const end = Math.min(samples.length, at + size);
        if (rmsOf(samples, at, end) < SILENCE_RMS) continue;
        for (let i = at; i < end; i++) sum += samples[i] * samples[i];
        count += end - at;
    }
    return count ? Math.sqrt(sum / count) : 0;
}

/** Brings the speech to the target loudness; what would go above the knee is bent, so nothing clips. */
export function levelLoudness(samples: Float32Array, rate: number, target = TARGET_RMS): Float32Array {
    const rms = speechRms(samples, rate);
    if (rms === 0) return samples.slice();
    const gain = target / rms;
    const out = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
        const x = samples[i] * gain;
        const a = Math.abs(x);
        out[i] = a <= KNEE ? x : Math.sign(x) * (KNEE + (CEILING - KNEE) * Math.tanh((a - KNEE) / (CEILING - KNEE)));
    }
    return out;
}

/** Pieces of one request one after the other, with a pause between them. */
export function joinChunks(chunks: Float32Array[], rate: number): Float32Array {
    const gap = Math.round(CHUNK_GAP_SECONDS * rate);
    const length = chunks.reduce((n, c) => n + c.length, 0) + gap * Math.max(0, chunks.length - 1);
    const out = new Float32Array(length);
    let at = 0;
    for (const [i, chunk] of chunks.entries()) {
        if (i > 0) at += gap;
        out.set(chunk, at);
        at += chunk.length;
    }
    return out;
}

/**
 * The sound of a whole request: the silence at the ends of each piece cut (so the pause between two is always the same,
 * the gap and the bit that is kept), the pieces joined, and the loudness levelled over all of them.
 */
export function finishSpeech(chunks: Float32Array[], rate: number): Float32Array {
    const pieces = chunks.map(chunk => cutSilence(chunk, rate)).filter(piece => piece.length > 0);
    return pieces.length === 0 ? new Float32Array(Math.round(rate * EMPTY_SECONDS)) : levelLoudness(joinChunks(pieces, rate), rate);
}

/** 16-bit mono PCM in a WAV, built in memory. */
export function toWav(samples: Float32Array, rate: number): Buffer {
    const dataSize = samples.length * 2;
    const wav = Buffer.alloc(44 + dataSize);
    wav.write('RIFF', 0, 'ascii');
    wav.writeUInt32LE(36 + dataSize, 4);
    wav.write('WAVEfmt ', 8, 'ascii');
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20); // PCM
    wav.writeUInt16LE(1, 22); // mono
    wav.writeUInt32LE(rate, 24);
    wav.writeUInt32LE(rate * 2, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36, 'ascii');
    wav.writeUInt32LE(dataSize, 40);
    for (let i = 0; i < samples.length; i++) {
        const x = Math.max(-1, Math.min(1, samples[i]));
        wav.writeInt16LE(Math.round(Math.abs(x) * 32767) * Math.sign(x), 44 + i * 2);
    }
    return wav;
}
