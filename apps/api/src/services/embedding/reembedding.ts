import { embeddingRepo } from '@/repositories/embedding/embedding.repo';
import type { TextEmbedder } from '@/embedding';

/**
 * Re-embedding after a model change (ADR 0006). Each desktop vector records the model that made it and the text it was
 * made from; when the embedder's `modelKey` changes (a new model file or ONNX Runtime version), every older vector is
 * embedded again from that text, in the background, a batch at a time. Until a row is re-embedded, search leaves it out.
 * The text is cut into passages again first, so a row holding more than the model reads becomes several (#84).
 *
 * Progress is the rows themselves: a stopped or failed run leaves the rest with the old key, and the next launch carries
 * on. Nothing loads the model unless there is something to re-embed.
 */

export type ReembeddingStore = Pick<typeof embeddingRepo, 'countStale' | 'findStale' | 'replaceVectors'>;

export interface ReembedOptions {
    embedder: TextEmbedder;
    store?: ReembeddingStore;
    /** Rows per round: read, embed (outside any transaction), then written in one transaction. */
    batchSize?: number;
    signal?: AbortSignal;
    log?: (line: string) => void;
}

export interface ReembedResult {
    /** Rows that had another model's vector when the run started. */
    stale: number;
    reembedded: number;
    /** True when the signal stopped the run before it finished. */
    stopped: boolean;
}

export const REEMBED_BATCH_SIZE = 64;

/** Re-embeds every vector made by a model other than `embedder.modelKey`. Rejects if embedding or writing fails. */
export async function reembedStaleVectors({
    embedder,
    store = embeddingRepo,
    batchSize = REEMBED_BATCH_SIZE,
    signal,
    log,
}: ReembedOptions): Promise<ReembedResult> {
    const model = embedder.modelKey;
    const stale = await store.countStale(model);
    if (stale === 0) return { stale, reembedded: 0, stopped: false };

    log?.(`re-embedding ${stale} vectors made by an older model (now ${model})`);
    const started = Date.now();
    let reembedded = 0;
    let afterId = 0;

    while (!signal?.aborted) {
        const rows = await store.findStale(model, afterId, batchSize);
        if (rows.length === 0) break;

        const chunks = await embedder.chunk(rows.map(row => row.embeddedText));
        // a text with nothing to cut (blank) is embedded as it is
        const texts = rows.map((row, i) => (chunks[i].length > 0 ? chunks[i].map(c => c.text) : [row.embeddedText]));
        const vectors = await embedder.embed(texts.flat());
        if (signal?.aborted) break;
        let next = 0;
        await store.replaceVectors(
            model,
            rows.map((row, i) => ({ embeddingId: row.embeddingId, passages: texts[i].map(text => ({ text, embedding: vectors[next++] })) }))
        );

        reembedded += rows.length;
        afterId = rows[rows.length - 1].embeddingId;
        // let requests waiting on the database or the embedder go first
        await new Promise(resolve => setImmediate(resolve));
    }

    const stopped = Boolean(signal?.aborted);
    log?.(`re-embedded ${reembedded} of ${stale} vectors in ${Date.now() - started} ms${stopped ? ' (stopped, resumes next launch)' : ''}`);
    return { stale, reembedded, stopped };
}

export interface BackgroundReembedding {
    /** Settles once the run has finished, failed or been stopped. Never rejects. */
    readonly done: Promise<ReembedResult | undefined>;
    /** Stops after the batch in progress and waits for it. */
    stop(): Promise<void>;
}

/** Starts reembedStaleVectors without awaiting it. A failure is logged and left for the next launch. */
export function startBackgroundReembedding(
    options: Omit<ReembedOptions, 'signal'> & { onError?: (error: unknown) => void }
): BackgroundReembedding {
    const controller = new AbortController();
    const done = reembedStaleVectors({ ...options, signal: controller.signal }).catch(error => {
        options.onError?.(error);
        return undefined;
    });
    return {
        done,
        stop: async () => {
            controller.abort();
            await done;
        },
    };
}
