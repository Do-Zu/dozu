/**
 * Embeddings in the Local Service (ADR 0006). Callers use `localEmbedder` (or `textSimilarity`); the model contract is
 * in model.ts, the Python-equal tokenization and pooling in encoding.ts, the worker in embedder.worker.ts.
 *
 * Seams for later work:
 * - #83 (done): each vector is stored with the embedder's `modelKey` and re-embedded in the background when it changes.
 * - #84 (done): `localEmbedder.embed` cuts each text at 128 tokens; `localEmbedder.chunk` (chunking.ts) splits longer
 *   text into passages that fit, and stored sources are embedded passage by passage.
 * - #85 (Provider embeddings): a second `TextEmbedder` with its own `modelKey`.
 */
import logger from '@/utils/logger';
import { LocalEmbedder } from './localEmbedder';

export { EMBEDDING_MODEL, EMBEDDING_MODEL_KEY, resolveEmbeddingModelDir } from './model';
export { EmbeddingUnavailable, LocalEmbedder } from './localEmbedder';
export type { TextChunk } from './chunking';
export type { EmbedderStatus, TextEmbedder } from './localEmbedder';

/** The Local Service's embedder: the model loads on first use, in a worker thread. */
export const localEmbedder = new LocalEmbedder({ log: line => logger.info(line) });

/** Dot product of two unit vectors, i.e. their cosine similarity. */
export function dot(a: number[], b: number[]): number {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
}

/** Cosine similarity of two texts, each embedded alone (as the Python service's /embedding/compare did). */
export async function textSimilarity(query: string, pattern: string, embedder: Pick<LocalEmbedder, 'embedOne'> = localEmbedder): Promise<number> {
    const q = await embedder.embedOne(query);
    const p = await embedder.embedOne(pattern);
    return dot(q, p);
}
