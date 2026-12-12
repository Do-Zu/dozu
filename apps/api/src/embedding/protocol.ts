/** Messages between LocalEmbedder (Local Service main thread) and embedder.worker. */
import type { TextChunk } from './chunking';
import type { EmbeddingErrorCode } from './model';

export interface WorkerData {
    modelDir: string;
    threads: number;
}

export type ToWorker = { type: 'embed' | 'chunk'; id: number; texts: string[] };

export type FromWorker =
    | { type: 'ready'; onnxRuntime: string; threadId: number }
    | { type: 'load-error'; code: EmbeddingErrorCode; message: string }
    | { type: 'result'; id: number; vectors: Float32Array[] }
    | { type: 'chunks'; id: number; chunks: TextChunk[][] }
    | { type: 'error'; id: number; code: EmbeddingErrorCode; message: string };
