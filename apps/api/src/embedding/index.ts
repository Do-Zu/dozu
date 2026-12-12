/**
 * Embeddings in the Local Service (ADR 0006). Callers use `localEmbedder` (or `textSimilarity`); the model contract is
 * in model.ts, the Python-equal tokenization and pooling in encoding.ts, the worker in embedder.worker.ts.
 *
 * Seams for later work:
 * - #83 (pgvector storage and search): store `EMBEDDING_MODEL_KEY` in `embeddings.embedding_model` with each vector.
 * - #84 (128-token chunks): `localEmbedder.embed` cuts each text at 128 tokens; split pages before calling it.
 * - #85 (Provider embeddings): a second implementation of `embed(texts)` keyed by its own model key.
 */
import logger from '@/utils/logger';
import { LocalEmbedder } from './localEmbedder';

export { EMBEDDING_MODEL, EMBEDDING_MODEL_KEY, resolveEmbeddingModelDir } from './model';
export { EmbeddingUnavailable, LocalEmbedder } from './localEmbedder';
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
