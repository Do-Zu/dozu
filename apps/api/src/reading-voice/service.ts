/**
 * The reading voice of the Local Service (docs/whiteboard-reading-voice.md): the model on this computer, its download,
 * the speed test, loading it ahead of use, and the sound of one piece of text. Text and sound are only ever in memory
 * and never in a log or an error message.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Device, readDevice, SUGGESTED_MEMORY_BYTES } from '../voice/device';
import { DownloaderOptions, ModelDownloader } from '../voice/download';
import { downloadBytes, hasModelFiles, removeModelFiles } from '../voice/model';
import type { Rating, VoiceStatus } from '../voice/service';
import { toWav } from './audio';
import { LANGUAGES, Language, READING_VOICE_MEMORY_BYTES, READING_VOICE_REQUIRED_DISK_BYTES, ReadingVoiceModel, Voice, VOICES } from './model';
import { Priority, Speaker } from './speaker';
import { speechWeights } from './text';

export type ReadingVoiceStatus = VoiceStatus;
export type Speed = NonNullable<VoiceStatus['speed']>;

export class ReadingVoiceError extends Error {
    constructor(
        public readonly code: 'reading_voice_not_installed' | 'reading_voice_no_space' | 'reading_voice_bad_request',
        message: string
    ) {
        super(message);
        this.name = 'ReadingVoiceError';
    }
}

export const MAX_TEXT_CHARS = 2000;
const SPEED_FILE = 'speed.json';

/** The speed test makes this sentence (14 words) with the first voice and times it. */
export const SPEED_TEST_TEXT = 'The quick brown fox jumps over the lazy dog while the sun sets slowly.';

/** Time to make a sound, against how long the sound lasts: up to 0.6 is good, up to 1 is fair. */
export const ratingOf = (makeSeconds: number, soundSeconds: number): Rating => {
    const ratio = makeSeconds / soundSeconds;
    return ratio <= 0.6 ? 'good' : ratio <= 1 ? 'fair' : 'slow';
};

export interface SpeechRequest {
    text: string;
    language: Language;
    voice: Voice;
    priority: Priority;
}

/** What the body of a request must be: text of 1 to 2000 characters, a language, a voice, and how urgent it is. */
export function parseSpeechRequest(body: unknown): SpeechRequest {
    const bad = (message: string) => new ReadingVoiceError('reading_voice_bad_request', message);
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw bad('The body must be a JSON object');
    const { text, language, voice, priority = 'now' } = body as Record<string, unknown>;
    if (typeof text !== 'string') throw bad('text must be a string');
    const trimmed = text.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_TEXT_CHARS) throw bad(`text must have 1 to ${MAX_TEXT_CHARS} characters`);
    if (!LANGUAGES.includes(language as Language)) throw bad(`language must be one of ${LANGUAGES.join(', ')}`);
    if (!VOICES.includes(voice as Voice)) throw bad(`voice must be one of ${VOICES.join(', ')}`);
    if (priority !== 'now' && priority !== 'ahead') throw bad("priority must be 'now' or 'ahead'");
    return { text: trimmed, language: language as Language, voice: voice as Voice, priority };
}

export interface ReadingVoiceServiceOptions {
    /** The folder of the model files. */
    dir: string;
    model: ReadingVoiceModel;
    speaker?: Pick<Speaker, 'speak' | 'load' | 'unload'>;
    device?: () => Promise<Device>;
    download?: Pick<DownloaderOptions, 'fetch' | 'url' | 'stallMs'>;
    /** How long the model is kept after its last use (development and tests). */
    idleMs?: number;
    log?: (line: string) => void;
}

export class ReadingVoiceService {
    readonly downloader: ModelDownloader;
    private readonly speaker: Pick<Speaker, 'speak' | 'load' | 'unload'>;
    private cleaned = false;

    constructor(private readonly options: ReadingVoiceServiceOptions) {
        const { dir, model, log } = options;
        this.downloader = new ModelDownloader({ dir, model, log, label: 'reading voice', ...options.download });
        this.speaker = options.speaker ?? new Speaker({ modelDir: dir, model, idleMs: options.idleMs, log });
    }

    private installed(): boolean {
        return hasModelFiles(this.options.dir, this.options.model);
    }

    private device(): Promise<Device> {
        return this.options.device?.() ?? readDevice(this.options.dir, READING_VOICE_REQUIRED_DISK_BYTES);
    }

    async status(): Promise<ReadingVoiceStatus> {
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
                memoryBytes: READING_VOICE_MEMORY_BYTES,
                suggestedMemoryBytes: SUGGESTED_MEMORY_BYTES,
                requiredDiskBytes: READING_VOICE_REQUIRED_DISK_BYTES,
            },
            device: await this.device(),
            receivedBytes: download.state === 'idle' ? 0 : download.received,
            error: download.state === 'failed' ? download.code : null,
            speed: installed ? await this.speed() : null,
        };
    }

    async startDownload(): Promise<ReadingVoiceStatus> {
        if (!this.installed()) {
            if (!(await this.device()).enoughDisk) throw new ReadingVoiceError('reading_voice_no_space', 'There is not enough free disk space for the reading voice');
            this.downloader.start();
        }
        return this.status();
    }

    async cancelDownload(): Promise<ReadingVoiceStatus> {
        await this.downloader.cancel();
        return this.status();
    }

    async deleteModel(): Promise<ReadingVoiceStatus> {
        await this.downloader.cancel();
        await this.speaker.unload();
        const { dir, model } = this.options;
        await removeModelFiles(dir, model, [SPEED_FILE]);
        return this.status();
    }

    /** Starts loading the model and answers at once: used when an explanation opens. Nothing to do without the model. */
    async load(): Promise<ReadingVoiceStatus> {
        if (this.installed()) {
            // a model that cannot be loaded says so at the first speech request
            this.speaker.load().catch(error => this.options.log?.(`reading voice could not be loaded: ${error instanceof Error ? error.message : String(error)}`));
        }
        return this.status();
    }

    private async speed(): Promise<Speed | null> {
        try {
            const { seconds, soundSeconds } = JSON.parse(await fs.promises.readFile(path.join(this.options.dir, SPEED_FILE), 'utf8'));
            return seconds > 0 && soundSeconds > 0 ? { seconds, rating: ratingOf(seconds, soundSeconds) } : null;
        } catch {
            return null;
        }
    }

    async speedTest(signal?: AbortSignal): Promise<Speed> {
        this.requireInstalled();
        // the model is loaded first, so the time is the time to make the sound
        await this.speaker.load();
        const sound = await this.speaker.speak({ text: SPEED_TEST_TEXT, language: 'en', voice: 'F1' }, 'now', signal);
        const soundSeconds = sound.samples.length / sound.sampleRate;
        await fs.promises.writeFile(path.join(this.options.dir, SPEED_FILE), JSON.stringify({ seconds: sound.seconds, soundSeconds }));
        return { seconds: sound.seconds, rating: ratingOf(sound.seconds, soundSeconds) };
    }

    /** One text as a WAV, and the weight of each of its words. */
    async speak(body: unknown, signal?: AbortSignal): Promise<{ wav: Buffer; weights: number[] }> {
        const request = parseSpeechRequest(body);
        this.requireInstalled();
        const sound = await this.speaker.speak({ text: request.text, language: request.language, voice: request.voice }, request.priority, signal);
        return { wav: toWav(sound.samples, sound.sampleRate), weights: speechWeights(request.text, request.language) };
    }

    private requireInstalled(): void {
        if (!this.installed()) throw new ReadingVoiceError('reading_voice_not_installed', 'The reading voice is not downloaded');
    }
}
