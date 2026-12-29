/** Whisper's vocabulary is written in GPT-2's printable-character-per-byte alphabet. No `@/` imports. */

function byteTable(): Map<string, number> {
    const printable = (b: number) => (b >= 33 && b <= 126) || (b >= 161 && b <= 172) || (b >= 174 && b <= 255);
    const table = new Map<string, number>();
    let extra = 0;
    for (let b = 0; b < 256; b++) table.set(String.fromCharCode(printable(b) ? b : 256 + extra++), b);
    return table;
}

const BYTES = byteTable();

/** Token ids to text. The bytes are joined before they are read as UTF-8: one Vietnamese letter can span two tokens. */
export function createTextDecoder(vocab: Record<string, number>): (ids: number[]) => string {
    const words = new Map(Object.entries(vocab).map(([token, id]) => [id, token]));
    return ids => {
        const bytes = ids.flatMap(id => [...(words.get(id) ?? '')].map(c => BYTES.get(c) ?? 32));
        // a loop cut in the middle of a letter leaves a replacement character: it is dropped
        return Buffer.from(bytes).toString('utf8').replace(/\uFFFD/g, '').trim();
    };
}
