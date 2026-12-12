/**
 * Tokenization, batching and pooling, written to match services/embedding's ModelManager (onnx-int8) exactly:
 * `<s>` + up to 126 body tokens + `</s>`, padding with id 0 to the longest text of the batch, mean pooling over the
 * attention mask, then L2 normalization. Text is normalized to NFC first: on decomposed (NFD) Vietnamese the Python
 * tokenizer dropped the accents and the JS one does not, so NFC is what keeps the two equal (prototype FINDINGS.md).
 *
 * Pure functions, loaded inside the embedding worker thread: no `@/` imports.
 */
import { EMBEDDING_MODEL } from './model';

/** The part of @huggingface/tokenizers' Tokenizer this module uses. */
export interface TextTokenizer {
    encode(text: string, options: { add_special_tokens: boolean }): { ids: number[] };
}

const CLS_ID = 0; // <s>
const SEP_ID = 2; // </s>
/** The Python service padded with id 0 ("[PAD]" is not in the vocabulary). */
export const PAD_ID = 0;
/** Texts per ONNX run, as the Python service's embed_batch. Batch membership changes the vectors slightly. */
export const CHUNK_SIZE = 16;

export const normalizeText = (text: string): string => text.normalize('NFC');

/** How many tokens the model needs for the whole text, special tokens included (not cut). */
export function tokenCount(tokenizer: TextTokenizer, text: string): number {
    return tokenizer.encode(normalizeText(text), { add_special_tokens: false }).ids.length + 2;
}

/** Token ids of one text, special tokens included, cut to the model's 128 tokens. */
export function tokenIds(tokenizer: TextTokenizer, text: string, maxTokens: number = EMBEDDING_MODEL.maxTokens): number[] {
    const body = tokenizer.encode(normalizeText(text), { add_special_tokens: false }).ids.slice(0, maxTokens - 2);
    return [CLS_ID, ...body, SEP_ID];
}

export interface BatchTensors {
    batch: number;
    length: number;
    inputIds: BigInt64Array;
    attentionMask: BigInt64Array;
    tokenTypeIds: BigInt64Array;
    /** Real (unpadded) length of each text. */
    lengths: number[];
}

/** One padded [batch, length] input for the model. */
export function buildBatch(encoded: number[][]): BatchTensors {
    const batch = encoded.length;
    const length = Math.max(...encoded.map(e => e.length));
    const inputIds = new BigInt64Array(batch * length).fill(BigInt(PAD_ID));
    const attentionMask = new BigInt64Array(batch * length);
    const tokenTypeIds = new BigInt64Array(batch * length);
    encoded.forEach((ids, b) =>
        ids.forEach((id, j) => {
            inputIds[b * length + j] = BigInt(id);
            attentionMask[b * length + j] = 1n;
        })
    );
    return { batch, length, inputIds, attentionMask, tokenTypeIds, lengths: encoded.map(e => e.length) };
}

/**
 * Mean of the hidden states over each text's real tokens, then L2-normalized. `hidden` is [batch, length, dim].
 * Sums in float64 and casts once, which matched numpy's float32 result to within 6e-8.
 */
export function meanPoolNormalize(hidden: Float32Array, lengths: number[], length: number, dim: number = EMBEDDING_MODEL.dimensions): Float32Array[] {
    if (hidden.length !== lengths.length * length * dim) throw new Error(`Unexpected model output size ${hidden.length}`);
    return lengths.map((n, b) => {
        const v = new Float64Array(dim);
        for (let j = 0; j < n; j++) {
            const o = (b * length + j) * dim;
            for (let d = 0; d < dim; d++) v[d] += hidden[o + d];
        }
        let norm = 0;
        for (let d = 0; d < dim; d++) {
            v[d] /= Math.max(n, 1e-9);
            norm += v[d] * v[d];
        }
        norm = Math.max(Math.sqrt(norm), 1e-12);
        const out = new Float32Array(dim);
        for (let d = 0; d < dim; d++) out[d] = v[d] / norm;
        return out;
    });
}

/** The contract the Python service enforced: `dim` finite values per text, unit length. */
export function checkVectors(vectors: Float32Array[], dim: number = EMBEDDING_MODEL.dimensions): void {
    for (const v of vectors) {
        if (v.length !== dim) throw new Error(`Embedding contract requires ${dim} values per text`);
        let norm = 0;
        for (const x of v) {
            if (!Number.isFinite(x)) throw new Error('Embedding contract requires finite values');
            norm += x * x;
        }
        if (Math.abs(Math.sqrt(norm) - 1) > 1e-4) throw new Error('Embedding vectors must be normalized');
    }
}
