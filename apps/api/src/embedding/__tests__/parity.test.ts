/**
 * Output parity with the Python embedding service (ADR 0006): the same token ids and the same vectors, within
 * float32 rounding, for English, Vietnamese (composed and decomposed), empty, emoji/CJK and over-long text.
 */
import fs from 'node:fs';
import path from 'node:path';
import { EmbeddingEngine, loadEngine } from '../engine';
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
/** The prototype measured min cosine 0.99999992 and max |delta| 6e-8 against these vectors. */
const expectSameVector = (actual: ArrayLike<number>, expected: number[]) => {
    expect(actual.length).toBe(EMBEDDING_MODEL.dimensions);
    expect(dot(actual, expected)).toBeGreaterThan(0.9999999);
    expect(maxAbs(actual, expected)).toBeLessThan(1e-6);
};
const isVietnamese = (text: string) => text.normalize('NFD') !== text;

describeWithModel('embedding parity with the Python service (onnxruntime 1.23.2)', () => {
    let engine: EmbeddingEngine;
    beforeAll(async () => {
        engine = await loadEngine({ modelDir, threads: reference.threads });
    }, 60000);

    it('loads the pinned ONNX Runtime', () => {
        expect(engine.onnxRuntime).toBe(reference.onnxruntime);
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
