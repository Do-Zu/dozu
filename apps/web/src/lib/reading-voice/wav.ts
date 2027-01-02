/** How long a WAV file of PCM sound is, read from its header: nothing is decoded. `null` when it is no such file. */
export function wavSeconds(wav: ArrayBuffer): number | null {
    if (wav.byteLength < 44) return null;
    const view = new DataView(wav);
    const tag = (at: number) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
    if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
    let rate = 0;
    let frame = 0;
    // the chunks follow each other; `fmt ` says how the sound is stored and `data` holds it
    for (let at = 12; at + 8 <= wav.byteLength; ) {
        const size = view.getUint32(at + 4, true);
        if (tag(at) === 'fmt ' && at + 24 <= wav.byteLength) {
            const channels = view.getUint16(at + 10, true);
            rate = view.getUint32(at + 12, true);
            frame = channels * (view.getUint16(at + 22, true) / 8);
        } else if (tag(at) === 'data') {
            // a header that promises more than arrived is read as what arrived
            const bytes = Math.min(size, wav.byteLength - at - 8);
            return rate > 0 && frame > 0 ? bytes / frame / rate : null;
        }
        at += 8 + size + (size % 2);
    }
    return null;
}
