/** The pure parts of recording: what is sent to the Local Service and how spoken text joins what is typed. */

export const VOICE_SAMPLE_RATE = 16000;
/** A recording stops by itself here. */
export const MAX_RECORD_SECONDS = 60;
/** Below this level, for this long, the microphone is giving nothing worth hearing: the Learner is told. */
export const QUIET_LEVEL = 0.008;
export const QUIET_AFTER_SECONDS = 3;

/** Mono samples in [-1, 1] as 16-bit little-endian PCM, at most one recording's worth. */
export function toPcm16(channels: Float32Array[]): ArrayBuffer {
    const length = Math.min(channels[0]?.length ?? 0, MAX_RECORD_SECONDS * VOICE_SAMPLE_RATE);
    const view = new DataView(new ArrayBuffer(length * 2));
    for (let i = 0; i < length; i++) {
        let sum = 0;
        for (const channel of channels) sum += channel[i];
        const value = Math.round((sum / channels.length) * 32768);
        view.setInt16(2 * i, Math.max(-32768, Math.min(32767, value)), true);
    }
    return view.buffer;
}

/** How loud a stretch of samples is (root mean square). */
export function levelOf(samples: Float32Array): number {
    let sum = 0;
    samples.forEach((value) => (sum += value * value));
    return samples.length ? Math.sqrt(sum / samples.length) : 0;
}

/** Spoken text goes after what is already in the box, one space between. */
export function appendSpoken(typed: string, spoken: string): string {
    const added = spoken.trim();
    if (!added) return typed;
    const before = typed.replace(/\s+$/, '');
    return before ? `${before} ${added}` : added;
}

export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
