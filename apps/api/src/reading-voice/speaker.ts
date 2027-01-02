/**
 * The main thread's side of the reading voice worker. The model is loaded at the first request (or when asked to),
 * unloaded once nothing has asked for it for a while, and given one request at a time: what waits here is served
 * 'now' before 'ahead', and a request whose caller left never reaches the model, or stops between two denoising steps.
 */
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type { SpeechRequest } from './engine';
import type { ReadingVoiceModel } from './model';
import type { FromWorker, ToWorker, WorkerData } from './protocol';

export const IDLE_UNLOAD_MS = 2 * 60_000;
/** How long a worker is given to release its model before it is ended anyway. */
const CLOSE_MS = 5000;

/** 'now' is the sentence being waited for, 'ahead' one made early for later. */
export type Priority = 'now' | 'ahead';

export class SpeakerError extends Error {
    constructor(
        public readonly code: 'load_failed' | 'failed' | 'cancelled',
        message: string
    ) {
        super(message);
        this.name = 'SpeakerError';
    }
}

export interface SpokenSound {
    samples: Float32Array;
    sampleRate: number;
    /** Time the worker spent making it, without the load. */
    seconds: number;
}

export interface SpeakerOptions {
    modelDir: string;
    model: ReadingVoiceModel;
    idleMs?: number;
    /** The worker script (tests). Defaults to speaker.worker next to this file. */
    workerFile?: string;
    log?: (line: string) => void;
}

interface Entry {
    request: SpeechRequest;
    priority: Priority;
    signal?: AbortSignal;
    settled: boolean;
    resolve: (sound: SpokenSound) => void;
    reject: (error: Error) => void;
    onAbort: () => void;
}

/** Running TypeScript (the dev server): the worker needs a TypeScript loader of its own. */
function defaultWorker(): { file: string; execArgv?: string[] } {
    const ext = path.extname(__filename);
    const file = path.join(__dirname, `speaker.worker${ext}`);
    if (ext !== '.ts') return { file };
    return { file, execArgv: ['--require', require.resolve('ts-node/register/transpile-only')] };
}

const cancelled = () => new SpeakerError('cancelled', 'Cancelled');

export class Speaker {
    private worker?: Worker;
    private starting?: Promise<Worker>;
    private readonly queue: Entry[] = [];
    private running?: { id: number; entry: Entry };
    /** The entry taken from the queue that is waiting for the worker to be ready. */
    private taking = false;
    private nextId = 1;
    private idle?: NodeJS.Timeout;

    constructor(private readonly options: SpeakerOptions) {}

    get loaded(): boolean {
        return this.worker !== undefined;
    }

    /** Requests waiting, not counting the one being made (tests). */
    get waiting(): number {
        return this.queue.length;
    }

    /** Loads the model without doing any work. It is unloaded again if nothing comes. */
    async load(): Promise<void> {
        await this.ready();
        this.armIdle();
    }

    speak(request: SpeechRequest, priority: Priority, signal?: AbortSignal): Promise<SpokenSound> {
        return new Promise<SpokenSound>((resolve, reject) => {
            if (signal?.aborted) return reject(cancelled());
            const entry: Entry = {
                request,
                priority,
                signal,
                settled: false,
                resolve: sound => this.settle(entry, () => resolve(sound)),
                reject: error => this.settle(entry, () => reject(error)),
                onAbort: () => this.abandon(entry),
            };
            signal?.addEventListener('abort', entry.onAbort, { once: true });
            this.queue.push(entry);
            clearTimeout(this.idle);
            void this.pump();
        });
    }

    /** Releases the model and ends the worker; a later request starts a new one. */
    async unload(): Promise<void> {
        clearTimeout(this.idle);
        const worker = this.worker ?? (await this.starting?.catch(() => undefined));
        for (const entry of this.queue.splice(0)) entry.reject(new SpeakerError('cancelled', 'The reading voice was unloaded'));
        if (!worker) return;
        this.drop(worker, new SpeakerError('cancelled', 'The reading voice was unloaded'));
        await new Promise<void>(resolve => {
            const timer = setTimeout(resolve, CLOSE_MS);
            const closed = () => (clearTimeout(timer), resolve());
            worker.on('message', (message: FromWorker) => message.type === 'closed' && closed());
            worker.once('exit', closed);
            worker.postMessage({ type: 'close' } satisfies ToWorker);
        });
        await worker.terminate();
        this.options.log?.('reading voice unloaded');
    }

    private settle(entry: Entry, finish: () => void): void {
        if (entry.settled) return;
        entry.settled = true;
        entry.signal?.removeEventListener('abort', entry.onAbort);
        finish();
    }

    /** The caller left: out of the queue at once, or stopped while it is being made. */
    private abandon(entry: Entry): void {
        const at = this.queue.indexOf(entry);
        if (at >= 0) this.queue.splice(at, 1);
        else if (this.running?.entry === entry) this.worker?.postMessage({ type: 'cancel', id: this.running.id } satisfies ToWorker);
        // an entry that is being given to the worker is found settled when its turn comes
        entry.reject(cancelled());
        if (this.queue.length === 0 && !this.running) this.armIdle();
    }

    private armIdle(): void {
        clearTimeout(this.idle);
        if (!this.worker || this.running || this.queue.length > 0 || this.taking) return;
        this.idle = setTimeout(() => void this.unload(), this.options.idleMs ?? IDLE_UNLOAD_MS);
        this.idle.unref();
    }

    /** 'now' first, and in the order asked within the same priority. */
    private takeNext(): Entry | undefined {
        const at = this.queue.findIndex(e => e.priority === 'now');
        return this.queue.splice(at >= 0 ? at : 0, 1)[0];
    }

    /** Gives the worker the next request, when it is free. */
    private async pump(): Promise<void> {
        if (this.running || this.taking || this.queue.length === 0) return;
        const entry = this.takeNext()!;
        this.taking = true;
        let worker: Worker;
        try {
            worker = await this.ready();
        } catch (error) {
            this.taking = false;
            // nothing can be made: everyone waiting is told, and the next request tries to load again
            for (const e of [entry, ...this.queue.splice(0)]) e.reject(error as Error);
            return;
        }
        this.taking = false;
        // the caller left while the model loaded, or the model was unloaded meanwhile
        if (this.worker !== worker) entry.reject(cancelled());
        if (entry.settled) return void this.pump().then(() => this.armIdle());
        const id = this.nextId++;
        this.running = { id, entry };
        worker.postMessage({ type: 'speak', id, request: entry.request } satisfies ToWorker);
    }

    private finished(id: number, finish: (entry: Entry) => void): void {
        if (this.running?.id !== id) return;
        const { entry } = this.running;
        this.running = undefined;
        finish(entry);
        void this.pump().then(() => this.armIdle());
    }

    private drop(worker: Worker, error: Error): void {
        if (this.worker !== worker) return;
        this.worker = undefined;
        const running = this.running;
        this.running = undefined;
        running?.entry.reject(error);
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
                        this.options.log?.(`reading voice ready in ${Date.now() - started} ms`);
                        resolve(worker);
                        return;
                    case 'load-error':
                        void worker.terminate();
                        reject(new SpeakerError('load_failed', message.message));
                        return;
                    case 'result':
                        this.finished(message.id, entry => entry.resolve({ samples: message.samples, sampleRate: message.sampleRate, seconds: message.seconds }));
                        return;
                    case 'error':
                        this.finished(message.id, entry => entry.reject(message.cancelled ? cancelled() : new SpeakerError('failed', message.message)));
                        return;
                }
            });
            const fail = (error: Error) => {
                if (!isReady) reject(new SpeakerError('load_failed', `The reading voice worker stopped while loading: ${error.message}`));
                else {
                    this.drop(worker, new SpeakerError('failed', `The reading voice worker stopped: ${error.message}`));
                    void this.pump();
                }
            };
            worker.on('error', fail);
            worker.on('exit', code => fail(new Error(`exit code ${code}`)));
        });
    }
}
