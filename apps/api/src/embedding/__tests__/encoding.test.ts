import { buildBatch, checkVectors, meanPoolNormalize, normalizeText, PAD_ID, TextTokenizer, tokenIds } from '../encoding';

/** One id per character, so lengths are easy to reason about. */
const charTokenizer: TextTokenizer = { encode: text => ({ ids: Array.from(text, c => c.codePointAt(0)!) }) };

describe('tokenIds', () => {
    it('wraps the body in <s> (0) and </s> (2)', () => {
        expect(tokenIds(charTokenizer, 'ab')).toEqual([0, 97, 98, 2]);
        expect(tokenIds(charTokenizer, '')).toEqual([0, 2]);
    });

    it('cuts long text to 128 tokens including the special tokens', () => {
        const ids = tokenIds(charTokenizer, 'x'.repeat(500));
        expect(ids).toHaveLength(128);
        expect(ids[0]).toBe(0);
        expect(ids[127]).toBe(2);
    });

    it('tokenizes the NFC form, so decomposed Vietnamese gives the same ids as composed', () => {
        const nfc = 'Tiếng Việt có dấu: nhớ';
        const nfd = nfc.normalize('NFD');
        expect(nfd).not.toBe(nfc);
        expect(normalizeText(nfd)).toBe(nfc);
        expect(tokenIds(charTokenizer, nfd)).toEqual(tokenIds(charTokenizer, nfc));
    });
});

describe('buildBatch', () => {
    it('pads to the longest text with id 0 and masks the padding', () => {
        const t = buildBatch([[0, 5, 2], [0, 7, 8, 9, 2]]);
        expect(t.batch).toBe(2);
        expect(t.length).toBe(5);
        expect(t.lengths).toEqual([3, 5]);
        expect(Array.from(t.inputIds, Number)).toEqual([0, 5, 2, PAD_ID, PAD_ID, 0, 7, 8, 9, 2]);
        expect(Array.from(t.attentionMask, Number)).toEqual([1, 1, 1, 0, 0, 1, 1, 1, 1, 1]);
        expect(Array.from(t.tokenTypeIds, Number)).toEqual(new Array(10).fill(0));
    });
});

describe('meanPoolNormalize', () => {
    it('averages only the real tokens, then scales to unit length', () => {
        // batch 2, length 3, dim 2; text 0 has 2 real tokens, text 1 has 3
        const hidden = new Float32Array([1, 0, 3, 0, 100, 100, 0, 1, 0, 2, 0, 3]);
        const [a, b] = meanPoolNormalize(hidden, [2, 3], 3, 2);
        expect(Array.from(a)).toEqual([1, 0]); // the padded position (100, 100) is ignored
        expect(Array.from(b)).toEqual([0, 1]);
    });

    it('rejects output of the wrong size', () => {
        expect(() => meanPoolNormalize(new Float32Array(5), [1], 1, 2)).toThrow('Unexpected model output size');
    });
});

describe('checkVectors', () => {
    it('accepts unit vectors and rejects the rest', () => {
        expect(() => checkVectors([new Float32Array([0.6, 0.8])], 2)).not.toThrow();
        expect(() => checkVectors([new Float32Array([1, 1])], 2)).toThrow('normalized');
        expect(() => checkVectors([new Float32Array([NaN, 1])], 2)).toThrow('finite');
        expect(() => checkVectors([new Float32Array([1])], 2)).toThrow('2 values');
    });
});
