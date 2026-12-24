/**
 * Output parity with the Python embedding service (ADR 0006): the same token ids and the same vectors, within
 * float32 rounding, for English, Vietnamese (composed and decomposed), empty, emoji/CJK and over-long text.
 * Vectors come from the real worker thread (LocalEmbedder), the path the Local Service uses. (ONNX Runtime cannot run
 * inside jest's sandbox: its typed arrays belong to another realm than the native addon's.)
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadTokenizer } from '../engine';
import { tokenIds } from '../encoding';
import { LocalEmbedder } from '../localEmbedder';
import { EMBEDDING_MODEL } from '../model';
import { describeWithModel, modelDir } from './withModel';

interface Reference {
    onnxruntime: string;
    threads: number;
    single: { text: string; tokenIds: number[]; vector: number[] }[];
    batch: { texts: string[]; vectors: number[][] };
}
const reference: Reference = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'python-reference.json'), 'utf8'));

const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
};
const maxAbs = (a: ArrayLike<number>, b: ArrayLike<number>) => {
    let m = 0;
    for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
    return m;
};
/**
 * The prototype measured min cosine 0.99999992 and max |delta| 6e-8 against these vectors on the developer's machine.
 * The model is int8-quantized, and ONNX Runtime picks its integer matrix kernels from the CPU's instruction sets, so
 * another CPU rounds differently: GitHub's Windows runner measured cosine 0.9999995 and max |delta| 6.5e-5. The limits
 * allow that and still fail for anything that changes the meaning of a vector (a wrong token id, a wrong model, a
 * wrong normalization all move the cosine by far more than 1e-5).
 */
const expectSameVector = (actual: ArrayLike<number>, expected: number[]) => {
    expect(actual.length).toBe(EMBEDDING_MODEL.dimensions);
    expect(dot(actual, expected)).toBeGreaterThan(0.99999);
    expect(maxAbs(actual, expected)).toBeLessThan(1e-3);
};
const isVietnamese = (text: string) => text.normalize('NFD') !== text;

describeWithModel('embedding parity with the Python service (onnxruntime 1.23.2)', () => {
    const embedder = new LocalEmbedder({ modelDir, threads: reference.threads });
    let tokenizer: ReturnType<typeof loadTokenizer> | undefined; // loaded lazily: a skipped suite has no model files
    const engine = {
        tokenIds: (text: string) => tokenIds((tokenizer ??= loadTokenizer(modelDir)), text),
        embedBatch: (texts: string[]) => embedder.embed(texts),
    };
    beforeAll(() => embedder.embed(['warm up']), 60000);
    afterAll(() => embedder.close());

    it('the reference was made with the ONNX Runtime the service pins', () => {
        expect(reference.onnxruntime).toBe(EMBEDDING_MODEL.onnxRuntime);
    });

    it.each(reference.single.map(r => [r.text.slice(0, 40), r] as const))('same token ids: %s', (_, r) => {
        expect(engine.tokenIds(r.text)).toEqual(r.tokenIds);
    });

    it.each(reference.single.map(r => [r.text.slice(0, 40), r] as const))('same vector, embedded alone: %s', async (_, r) => {
        const [v] = await engine.embedBatch([r.text]);
        expectSameVector(v, r.vector);
    });

    it('same vectors for texts embedded together in one batch', async () => {
        const vectors = await engine.embedBatch(reference.batch.texts);
        vectors.forEach((v, i) => expectSameVector(v, reference.batch.vectors[i]));
    });

    const vietnamese = reference.single.filter(r => isVietnamese(r.text));
    it('the fixture has composed Vietnamese to decompose', () => {
        expect(vietnamese.length).toBeGreaterThanOrEqual(4);
    });

    it.each(vietnamese.map(r => [r.text.slice(0, 40), r] as const))('decomposed (NFD) Vietnamese gives the composed text\'s ids and vector: %s', async (_, r) => {
        const nfd = r.text.normalize('NFD');
        expect(nfd).not.toBe(r.text);
        expect(engine.tokenIds(nfd)).toEqual(r.tokenIds);
        const [v] = await engine.embedBatch([nfd]);
        expectSameVector(v, r.vector);
    });

    it('cuts over-long text at 128 tokens', () => {
        const long = reference.single.filter(r => r.tokenIds.length === EMBEDDING_MODEL.maxTokens);
        expect(long.length).toBeGreaterThan(0);
        for (const r of long) expect(engine.tokenIds(r.text + ' more words at the end')).toEqual(r.tokenIds);
    });
});
