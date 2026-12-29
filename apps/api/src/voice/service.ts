/**
 * Voice input of the Local Service (issue #185): the model on this computer, its download, the speed test and the
 * transcription of one recording. Audio is only ever in memory.
 */
import fs from 'node:fs';
import path from 'node:path';
import { hasSpeech, MAX_SECONDS, pcm16ToSamples } from './audio';
import { Device, MEMORY_IN_USE_BYTES, readDevice, REQUIRED_DISK_BYTES, SUGGESTED_MEMORY_BYTES } from './device';
import { DownloaderOptions, DownloadErrorCode, ModelDownloader } from './download';
import { SAMPLE_RATE } from './features';
import { downloadBytes, hasModelFiles, VoiceModel } from './model';
import { Transcriber } from './transcriber';

export type Rating = 'good' | 'fair' | 'slow';

export interface Speed {
    /** Seconds this computer takes for a 10 s clip. */
    seconds: number;
    rating: Rating;
}

export interface VoiceStatus {
    state: 'not_installed' | 'downloading' | 'failed' | 'installed';
    model: { name: string; downloadBytes: number; memoryBytes: number; suggestedMemoryBytes: number; requiredDiskBytes: number };
    device: Device;
    /** While downloading, or how far a failed download got. */
    receivedBytes: number;
    error: DownloadErrorCode | null;
    speed: Speed | null;
}

export class VoiceError extends Error {
    constructor(
        public readonly code: 'voice_not_installed' | 'voice_no_space' | 'voice_bad_audio',
        message: string
    ) {
        super(message);
        this.name = 'VoiceError';
    }
}

/** Length of the clip the speed test times, and the words a model writes for that much speech. */
export const TEST_SECONDS = 10;
const TEST_TOKENS = 30;
const SPEED_FILE = 'speed.json';

export const ratingOf = (seconds: number): Rating => (seconds <= 5 ? 'good' : seconds <= 10 ? 'fair' : 'slow');

/** A made-up sound for the speed test: how long the model takes does not depend on what is said. */
const testSound = () => Float32Array.from({ length: TEST_SECONDS * SAMPLE_RATE }, (_, i) => 0.2 * Math.sin((2 * Math.PI * 220 * i) / SAMPLE_RATE));

export interface VoiceServiceOptions {
    /** The folder of the model files. */
    dir: string;
    model: VoiceModel;
    transcriber?: Pick<Transcriber, 'run' | 'load' | 'unload'>;
    device?: () => Promise<Device>;
    download?: Pick<DownloaderOptions, 'fetch' | 'url' | 'stallMs'>;
    log?: (line: string) => void;
}

export class VoiceService {
    readonly downloader: ModelDownloader;
    private readonly transcriber: Pick<Transcriber, 'run' | 'load' | 'unload'>;
    private cleaned = false;

    constructor(private readonly options: VoiceServiceOptions) {
        const { dir, model, log } = options;
        this.downloader = new ModelDownloader({ dir, model, log, ...options.download });
        this.transcriber = options.transcriber ?? new Transcriber({ modelDir: dir, model, log });
    }

    private installed(): boolean {
        return hasModelFiles(this.options.dir, this.options.model);
    }

    private device(): Promise<Device> {
        return this.options.device?.() ?? readDevice(this.options.dir);
    }

    async status(): Promise<VoiceStatus> {
        // a download the app was closed in the middle of left its files behind
        if (!this.cleaned) {
            this.cleaned = true;
            await this.downloader.removeLeftovers();
        }
        const download = this.downloader.state();
        const installed = this.installed();
        const state = download.state !== 'idle' ? download.state : installed ? 'installed' : 'not_installed';
        return {
            state,
            model: {
                name: this.options.model.name,
                downloadBytes: downloadBytes(this.options.model),
                memoryBytes: MEMORY_IN_USE_BYTES,
                suggestedMemoryBytes: SUGGESTED_MEMORY_BYTES,
                requiredDiskBytes: REQUIRED_DISK_BYTES,
            },
            device: await this.device(),
            receivedBytes: download.state === 'idle' ? 0 : download.received,
            error: download.state === 'failed' ? download.code : null,
            speed: installed ? await this.speed() : null,
        };
    }

    async startDownload(): Promise<VoiceStatus> {
        if (!this.installed()) {
            if (!(await this.device()).enoughDisk) throw new VoiceError('voice_no_space', 'There is not enough free disk space for the voice model');
            this.downloader.start();
        }
        return this.status();
    }

    async cancelDownload(): Promise<VoiceStatus> {
        await this.downloader.cancel();
        return this.status();
    }

    async deleteModel(): Promise<VoiceStatus> {
        await this.downloader.cancel();
        await this.transcriber.unload();
        const { dir, model } = this.options;
        // only what this put there: the folder may have been named by a developer
        for (const f of [...model.files.map(f => f.path), SPEED_FILE]) await fs.promises.rm(path.join(dir, f), { force: true });
        // deepest first, so each is empty by the time its turn comes
        const folders = [...new Set([dir, ...model.files.map(f => path.dirname(path.join(dir, f.path)))])].sort((a, b) => b.length - a.length);
        for (const folder of folders) {
            await fs.promises.rmdir(folder).catch(() => undefined);
        }
        return this.status();
    }

    private async speed(): Promise<Speed | null> {
        try {
            const { seconds } = JSON.parse(await fs.promises.readFile(path.join(this.options.dir, SPEED_FILE), 'utf8'));
            return typeof seconds === 'number' && seconds > 0 ? { seconds, rating: ratingOf(seconds) } : null;
        } catch {
            return null;
        }
    }

    async speedTest(signal?: AbortSignal): Promise<Speed> {
        this.requireInstalled();
        await this.transcriber.load();
        const { seconds } = await this.transcriber.run({ type: 'benchmark', samples: testSound(), steps: TEST_TOKENS }, signal);
        await fs.promises.writeFile(path.join(this.options.dir, SPEED_FILE), JSON.stringify({ seconds }));
        return { seconds, rating: ratingOf(seconds) };
    }

    /** One recording, as 16 kHz mono 16-bit PCM. */
    async transcribe(pcm: Buffer, signal?: AbortSignal): Promise<{ text: string; heard: boolean }> {
        this.requireInstalled();
        if (pcm.length % 2 !== 0 || pcm.length > MAX_SECONDS * SAMPLE_RATE * 2) {
            throw new VoiceError('voice_bad_audio', `The audio must be 16 kHz mono 16-bit PCM of at most ${MAX_SECONDS} seconds`);
        }
        const samples = pcm16ToSamples(pcm);
        // never to the model: on silence it invents text
        if (!hasSpeech(samples)) return { text: '', heard: false };
        const { text = '' } = await this.transcriber.run({ type: 'transcribe', samples }, signal);
        return { text, heard: text !== '' };
    }

    private requireInstalled(): void {
        if (!this.installed()) throw new VoiceError('voice_not_installed', 'The voice model is not downloaded');
    }
}
