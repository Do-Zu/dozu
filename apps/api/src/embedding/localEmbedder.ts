/**
 * Text embeddings for the Local Service (ADR 0006), computed in-process with onnxruntime-node instead of the Python
 * service. The model runs in a worker thread, so a load or a long batch never blocks the event loop. Nothing is
 * loaded until the first text is embedded. If loading fails (missing file, wrong checksum, runtime error) the call
 * fails with a clear message and the next call tries again; if the worker dies, the next call starts a new one.
 */
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { ServiceUnavailable } from '@/core/error';
import type { TextChunk } from './chunking';
import { EMBEDDING_MODEL, EMBEDDING_MODEL_KEY, EmbeddingErrorCode, resolveEmbeddingModelDir, resolveEmbeddingThreads } from './model';
import type { FromWorker, ToWorker, WorkerData } from './protocol';

/** The model could not be loaded or run. Answered as 503 with a message that says what to do. */
export class EmbeddingUnavailable extends ServiceUnavailable {
    constructor(
        public readonly code: EmbeddingErrorCode,
        message: string
    ) {
        super(message);
        this.name = 'EmbeddingUnavailable';
    }
}

export type EmbedderState = 'idle' | 'loading' | 'ready';

export interface EmbedderStatus {
    state: EmbedderState;
    model: string;
    dimensions: number;
    /** Why the last load failed, until a load succeeds. */
    lastError?: string;
    /** The worker thread the model runs in, once ready (never 0, the service's main thread). */
    threadId?: number;
}

export interface LocalEmbedderOptions {
    /** Defaults to resolveEmbeddingModelDir() at first use. */
    modelDir?: string;
    threads?: number;
    /** The worker script (tests). Defaults to embedder.worker next to this file. */
    workerFile?: string;
    log?: (line: string) => void;
}

interface Pending {
    /** Takes the vectors of an `embed` request or the passages of a `chunk` request. */
    resolve: (value: never) => void;
    reject: (error: Error) => void;
}

/** Running TypeScript (ts-node dev server, jest): the worker needs a TypeScript loader of its own. */
function defaultWorker(): { file: string; execArgv?: string[] } {
    const ext = path.extname(__filename);
    const file = path.join(__dirname, `embedder.worker${ext}`);
    if (ext !== '.ts') return { file };
    return { file, execArgv: ['--require', require.resolve('ts-node/register/transpile-only')] };
}

/**
 * Something that turns texts into vectors. `modelKey` names the model, its file and runtime: it is stored with every
 * vector, and only vectors with the same key are compared (ADR 0006). A Provider embedder (#85) brings its own key.
 */
export interface TextEmbedder {
    readonly modelKey: string;
    /** Each text cut into passages this embedder reads whole: `embed` may cut off the rest of a longer text. */
    chunk(texts: string[]): Promise<TextChunk[][]>;
    embed(texts: string[]): Promise<number[][]>;
    embedOne(text: string): Promise<number[]>;
}

export class LocalEmbedder implements TextEmbedder {
    readonly modelKey = EMBEDDING_MODEL_KEY;
    private worker?: Worker;
    private starting?: Promise<Worker>;
    private readonly pending = new Map<number, Pending>();
    private nextId = 1;
    private lastError?: string;
    private workerThreadId?: number;

    constructor(private readonly options: LocalEmbedderOptions = {}) {}

    /** One unit-length 384-value vector per text, in order. Texts are normalized to NFC. */
    async embed(texts: string[]): Promise<number[][]> {
        if (texts.length === 0) return [];
        const vectors = await this.request<Float32Array[]>('embed', texts);
        return vectors.map(v => Array.from(v));
    }

    /** The passages of each text, each at most 128 tokens by the model's tokenizer, in order (chunking.ts). */
    async chunk(texts: string[]): Promise<TextChunk[][]> {
        if (texts.length === 0) return [];
        return this.request<TextChunk[][]>('chunk', texts);
    }

    /** One text alone (a batch of one), as the Python service's embed_single. */
    async embedOne(text: string): Promise<number[]> {
        const [vector] = await this.embed([text]);
        return vector;
    }

    status(): EmbedderStatus {
        const state: EmbedderState = this.worker ? 'ready' : this.starting ? 'loading' : 'idle';
        return {
            state,
            model: this.modelKey,
            dimensions: EMBEDDING_MODEL.dimensions,
            ...(this.lastError ? { lastError: this.lastError } : {}),
            ...(this.worker && this.workerThreadId !== undefined ? { threadId: this.workerThreadId } : {}),
        };
    }

    /** Stops the worker; a later call starts a new one. */
    async close(): Promise<void> {
        const worker = this.worker ?? (await this.starting?.catch(() => undefined));
        this.reset(new EmbeddingUnavailable('EMBEDDING_FAILED', 'The embedding worker was stopped'));
        await worker?.terminate();
    }

    private async request<T>(type: ToWorker['type'], texts: string[]): Promise<T> {
        const worker = await this.ready();
        const id = this.nextId++;
        return new Promise<T>((resolve, reject) => {
            this.pending.set(id, { resolve, reject });
            worker.postMessage({ type, id, texts } satisfies ToWorker);
        });
    }

    private ready(): Promise<Worker> {
        if (this.worker) return Promise.resolve(this.worker);
        this.starting ??= this.start().then(
            worker => {
                this.starting = undefined;
                this.worker = worker;
                this.lastError = undefined;
                return worker;
            },
            (error: Error) => {
                this.starting = undefined; // the next call tries again
                this.lastError = error.message;
                throw error;
            }
        );
        return this.starting;
    }

    private start(): Promise<Worker> {
        return new Promise<Worker>((resolve, reject) => {
            let workerData: WorkerData;
            try {
                workerData = { modelDir: this.options.modelDir ?? resolveEmbeddingModelDir(), threads: this.options.threads ?? resolveEmbeddingThreads() };
            } catch (error) {
                reject(new EmbeddingUnavailable('MODEL_LOAD_FAILED', (error as Error).message));
                return;
            }
            const { file, execArgv } = this.options.workerFile ? { file: this.options.workerFile, execArgv: undefined } : defaultWorker();
            const started = Date.now();
            const worker = new Worker(file, { workerData, ...(execArgv ? { execArgv } : {}) });
            worker.unref(); // an idle model never keeps the service from exiting
            let isReady = false;

            worker.on('message', (message: FromWorker) => {
                switch (message.type) {
                    case 'ready':
                        isReady = true;
                        this.workerThreadId = message.threadId;
                        this.options.log?.(`embedding model ready in ${Date.now() - started} ms (onnxruntime ${message.onnxRuntime})`);
                        resolve(worker);
                        return;
                    case 'load-error':
                        void worker.terminate();
                        reject(new EmbeddingUnavailable(message.code, message.message));
                        return;
                    case 'result':
                        this.settle(message.id, p => p.resolve(message.vectors as never));
                        return;
                    case 'chunks':
                        this.settle(message.id, p => p.resolve(message.chunks as never));
                        return;
                    case 'error':
                        this.settle(message.id, p => p.reject(new EmbeddingUnavailable(message.code, message.message)));
                        return;
                }
            });
            const fail = (error: Error) => {
                if (!isReady) {
                    reject(new EmbeddingUnavailable('MODEL_LOAD_FAILED', `The embedding worker stopped while loading: ${error.message}`));
                    return;
                }
                if (this.worker === worker) this.reset(new EmbeddingUnavailable('EMBEDDING_FAILED', `The embedding worker stopped: ${error.message}`));
            };
            worker.on('error', fail);
            worker.on('exit', code => fail(new Error(`exit code ${code}`)));
        });
    }

    private settle(id: number, fn: (p: Pending) => void) {
        const p = this.pending.get(id);
        if (!p) return;
        this.pending.delete(id);
        fn(p);
    }

    private reset(error: Error) {
        this.worker = undefined;
        for (const p of this.pending.values()) p.reject(error);
        this.pending.clear();
    }
}
