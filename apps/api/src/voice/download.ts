/**
 * Downloads a model: every file is streamed into `<folder>.partial`, checked against its hash, and the folder
 * takes its real name only once all of them match. Cancelling or failing removes what arrived.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileUrl, hasherFor, ModelFile, ModelManifest } from './model';

export type DownloadErrorCode = 'connection' | 'no_space' | 'corrupt' | 'failed';

export type DownloadState =
    | { state: 'idle' }
    | { state: 'downloading'; received: number }
    | { state: 'failed'; code: DownloadErrorCode; received: number };

/** A connection that sends nothing for this long is lost. */
const STALL_MS = 60_000;

export interface DownloaderOptions {
    dir: string;
    model: ModelManifest;
    fetch?: typeof fetch;
    url?: (file: ModelFile) => string;
    stallMs?: number;
    /** Names the model in the log, which never holds more than a file name. */
    label?: string;
    log?: (line: string) => void;
}

class CorruptFile extends Error {}

const codeOf = (error: unknown): DownloadErrorCode => {
    if (error instanceof CorruptFile) return 'corrupt';
    const code = (error as { code?: string }).code;
    if (code === 'ENOSPC') return 'no_space';
    // a failure to write is not the connection's fault
    return code === 'EACCES' || code === 'EPERM' || code === 'EROFS' ? 'failed' : 'connection';
};

export class ModelDownloader {
    private current: DownloadState = { state: 'idle' };
    private running?: { abort: AbortController; done: Promise<void> };

    constructor(private readonly options: DownloaderOptions) {}

    get partialDir(): string {
        return `${this.options.dir}.partial`;
    }

    state(): DownloadState {
        return this.current;
    }

    /** Starts the download and returns at once; `state()` tells how it goes. */
    start(): void {
        if (this.running) return;
        const abort = new AbortController();
        this.current = { state: 'downloading', received: 0 };
        const done = this.download(abort)
            .then(() => {
                this.current = { state: 'idle' };
            })
            .catch(async (error: unknown) => {
                const received = this.current.state === 'downloading' ? this.current.received : 0;
                await this.removePartial();
                const cancelled = abort.signal.aborted && abort.signal.reason === 'cancel';
                this.current = cancelled ? { state: 'idle' } : { state: 'failed', code: codeOf(error), received };
                if (!cancelled) this.options.log?.(`${this.options.label ?? 'voice model'} download failed: ${error instanceof Error ? error.message : String(error)}`);
            })
            .finally(() => {
                this.running = undefined;
            });
        this.running = { abort, done };
    }

    /** Stops the download and removes what arrived; also forgets a failure. */
    async cancel(): Promise<void> {
        const running = this.running;
        if (running) {
            running.abort.abort('cancel');
            await running.done;
        }
        this.current = { state: 'idle' };
    }

    /** Resolves when no download is running (tests). */
    async settled(): Promise<void> {
        await this.running?.done;
    }

    /** What a download the app was closed in the middle of left behind. */
    async removeLeftovers(): Promise<void> {
        if (!this.running) await this.removePartial();
    }

    private async removePartial(): Promise<void> {
        await fs.promises.rm(this.partialDir, { recursive: true, force: true }).catch(() => undefined);
    }

    private async download(abort: AbortController): Promise<void> {
        const { model, dir } = this.options;
        const request = this.options.fetch ?? fetch;
        const urlOf = this.options.url ?? (f => fileUrl(model, f));
        await fs.promises.rm(this.partialDir, { recursive: true, force: true });
        let stall: NodeJS.Timeout | undefined;
        const alive = () => {
            clearTimeout(stall);
            stall = setTimeout(() => abort.abort('stalled'), this.options.stallMs ?? STALL_MS);
        };
        try {
            for (const f of model.files) {
                const target = path.join(this.partialDir, f.path);
                await fs.promises.mkdir(path.dirname(target), { recursive: true });
                alive();
                const response = await request(urlOf(f), { signal: abort.signal });
                if (!response.ok || !response.body) throw new Error(`${response.status} for ${f.path}`);
                const hash = hasherFor(f);
                let bytes = 0;
                const count = new Transform({
                    transform: (chunk: Buffer, _encoding, done) => {
                        alive();
                        bytes += chunk.length;
                        if (bytes > f.bytes) return done(new CorruptFile(`${f.path} is longer than expected`));
                        hash.update(chunk);
                        if (this.current.state === 'downloading') this.current = { state: 'downloading', received: this.current.received + chunk.length };
                        done(null, chunk);
                    },
                });
                await pipeline(Readable.fromWeb(response.body as never), count, fs.createWriteStream(target), { signal: abort.signal });
                if (bytes !== f.bytes) throw new Error(`${f.path} ended early`);
                if (hash.digest('hex') !== f.hash) throw new CorruptFile(`${f.path} does not match its hash`);
            }
            await fs.promises.rm(dir, { recursive: true, force: true });
            await fs.promises.rename(this.partialDir, dir);
        } finally {
            clearTimeout(stall);
        }
    }
}
