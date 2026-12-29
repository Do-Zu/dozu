/**
 * The main thread's side of the voice worker. The model is loaded at the first request, not before, and unloaded once
 * nothing has asked for it for a while: it holds about 0.6 GB while loaded and up to 3 GB while working.
 */
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type { Language } from './engine';
import type { VoiceModel } from './model';
import type { FromWorker, ToWorker, WorkerData } from './protocol';

export const IDLE_UNLOAD_MS = 2 * 60_000;
/** How long a worker is given to release its model before it is ended anyway. */
const CLOSE_MS = 5000;

export class TranscriberError extends Error {
    constructor(
        public readonly code: 'load_failed' | 'failed' | 'cancelled',
        message: string
    ) {
        super(message);
        this.name = 'TranscriberError';
    }
}

export interface WorkResult {
    text?: string;
    language?: Language;
    /** Time spent in the worker on this request, without the load. */
    seconds: number;
}

export interface TranscriberOptions {
    modelDir: string;
    model: VoiceModel;
    idleMs?: number;
    /** The worker script (tests). Defaults to transcriber.worker next to this file. */
    workerFile?: string;
    log?: (line: string) => void;
}

type Job = { type: 'transcribe'; samples: Float32Array } | { type: 'benchmark'; samples: Float32Array; steps: number };

interface Pending {
    resolve: (result: WorkResult) => void;
    reject: (error: Error) => void;
}

/** Running TypeScript (the dev server): the worker needs a TypeScript loader of its own. */
function defaultWorker(): { file: string; execArgv?: string[] } {
    const ext = path.extname(__filename);
    const file = path.join(__dirname, `transcriber.worker${ext}`);
    if (ext !== '.ts') return { file };
    return { file, execArgv: ['--require', require.resolve('ts-node/register/transpile-only')] };
}

export class Transcriber {
    private worker?: Worker;
    private starting?: Promise<Worker>;
    private readonly pending = new Map<number, Pending>();
    private nextId = 1;
    private busy = 0;
    private idle?: NodeJS.Timeout;

    constructor(private readonly options: TranscriberOptions) {}

    get loaded(): boolean {
        return this.worker !== undefined;
    }

    async run(job: Job, signal?: AbortSignal): Promise<WorkResult> {
        this.busy++;
        clearTimeout(this.idle);
        try {
            const worker = await this.ready();
            if (signal?.aborted) throw new TranscriberError('cancelled', 'Cancelled');
            const id = this.nextId++;
            return await new Promise<WorkResult>((resolve, reject) => {
                const onAbort = () => {
                    worker.postMessage({ type: 'cancel', id } satisfies ToWorker);
                    this.pending.delete(id);
                    reject(new TranscriberError('cancelled', 'Cancelled'));
                };
                signal?.addEventListener('abort', onAbort, { once: true });
                const done = () => signal?.removeEventListener('abort', onAbort);
                this.pending.set(id, {
                    resolve: result => (done(), resolve(result)),
                    reject: error => (done(), reject(error)),
                });
                worker.postMessage({ ...job, id } satisfies ToWorker);
            });
        } finally {
            this.busy--;
            if (this.busy === 0 && this.worker) {
                this.idle = setTimeout(() => void this.unload(), this.options.idleMs ?? IDLE_UNLOAD_MS);
                this.idle.unref();
            }
        }
    }

    /** Loads the model without doing any work, so the speed test times the work alone. */
    async load(): Promise<void> {
        await this.ready();
    }

    /** Releases the model and ends the worker; a later request starts a new one. */
    async unload(): Promise<void> {
        clearTimeout(this.idle);
        const worker = this.worker ?? (await this.starting?.catch(() => undefined));
        if (!worker) return;
        this.drop(worker, new TranscriberError('cancelled', 'The voice model was unloaded'));
        await new Promise<void>(resolve => {
            const timer = setTimeout(resolve, CLOSE_MS);
            const closed = () => (clearTimeout(timer), resolve());
            worker.on('message', (message: FromWorker) => message.type === 'closed' && closed());
            worker.once('exit', closed);
            worker.postMessage({ type: 'close' } satisfies ToWorker);
        });
        await worker.terminate();
        this.options.log?.('voice model unloaded');
    }

    private drop(worker: Worker, error: Error): void {
        if (this.worker !== worker) return;
        this.worker = undefined;
        for (const id of this.pending.keys()) worker.postMessage({ type: 'cancel', id } satisfies ToWorker);
        for (const p of this.pending.values()) p.reject(error);
        this.pending.clear();
    }

    private ready(): Promise<Worker> {
        if (this.worker) return Promise.resolve(this.worker);
        this.starting ??= this.start().then(
            worker => {
                this.starting = undefined;
                this.worker = worker;
                return worker;
            },
            (error: Error) => {
                this.starting = undefined; // the next call tries again
                throw error;
            }
        );
        return this.starting;
    }

    private start(): Promise<Worker> {
        return new Promise<Worker>((resolve, reject) => {
            const { file, execArgv } = this.options.workerFile ? { file: this.options.workerFile, execArgv: undefined } : defaultWorker();
            const workerData: WorkerData = { modelDir: this.options.modelDir, model: this.options.model };
            const started = Date.now();
            const worker = new Worker(file, { workerData, ...(execArgv ? { execArgv } : {}) });
            worker.unref(); // an idle model never keeps the service from exiting
            let isReady = false;

            worker.on('message', (message: FromWorker) => {
                switch (message.type) {
                    case 'ready':
                        isReady = true;
                        this.options.log?.(`voice model ready in ${Date.now() - started} ms`);
                        resolve(worker);
                        return;
                    case 'load-error':
                        void worker.terminate();
                        reject(new TranscriberError('load_failed', message.message));
                        return;
                    case 'result':
                        this.pending.get(message.id)?.resolve(message);
                        this.pending.delete(message.id);
                        return;
                    case 'error':
                        this.pending.get(message.id)?.reject(new TranscriberError('failed', message.message));
                        this.pending.delete(message.id);
                        return;
                }
            });
            const fail = (error: Error) => {
                if (!isReady) reject(new TranscriberError('load_failed', `The voice worker stopped while loading: ${error.message}`));
                else this.drop(worker, new TranscriberError('failed', `The voice worker stopped: ${error.message}`));
            };
            worker.on('error', fail);
            worker.on('exit', code => fail(new Error(`exit code ${code}`)));
        });
    }
}
