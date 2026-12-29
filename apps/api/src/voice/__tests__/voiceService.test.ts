import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { judgeDevice, REQUIRED_DISK_BYTES } from '../device';
import { downloadBytes, hasModelFiles, VOICE_MODEL, VoiceModel, verifyVoiceModel } from '../model';
import { VoiceService } from '../service';
import { Transcriber } from '../transcriber';

/** A made-up model of three small files: nothing is downloaded and no model is run. */
const contents: Record<string, Buffer> = {
    'config.json': Buffer.from('{"small":true}'),
    'onnx/encoder.onnx': Buffer.alloc(3000, 1),
    'onnx/decoder.onnx': Buffer.alloc(5000, 2),
};
const sha = (name: string, data: Buffer) =>
    name === 'config.json' ? createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex') : createHash('sha256').update(data).digest('hex');
const MODEL: VoiceModel = {
    ...VOICE_MODEL,
    encoder: 'onnx/encoder.onnx',
    decoder: 'onnx/decoder.onnx',
    files: Object.entries(contents).map(([name, data]) => ({ path: name, bytes: data.length, hash: sha(name, data) })),
};

const good = () => judgeDevice({ totalMemoryBytes: 16 * 2 ** 30, freeDiskBytes: 100e9, processors: 8 });
const serve = (change: (name: string, data: Buffer) => Buffer = (_, d) => d) =>
    (async (url: string) => new Response(new Uint8Array(change(url, contents[url])))) as unknown as typeof fetch;

/** Bursts of a tone, as 16-bit PCM. */
const speech = (seconds: number) => {
    const out = Buffer.alloc(Math.round(seconds * 16000) * 2);
    for (let i = 0; i < out.length / 2; i++) out.writeInt16LE(Math.round(((i % 6400 < 4000 ? 6000 : 100) * Math.sin(i / 8))), i * 2);
    return out;
};

/** Stands in for transcriber.worker: no model, no ONNX Runtime. */
const FAKE_WORKER = `
const { parentPort, workerData } = require('node:worker_threads');
if (workerData.modelDir.includes('broken')) {
    parentPort.postMessage({ type: 'load-error', message: 'no model' });
} else {
    const waiting = new Map();
    parentPort.on('message', m => {
        if (m.type === 'close') return parentPort.postMessage({ type: 'closed' });
        if (m.type === 'cancel') return clearTimeout(waiting.get(m.id));
        const reply = () => parentPort.postMessage({ type: 'result', id: m.id, text: m.samples.length + ' samples', language: 'en', seconds: 2 });
        waiting.set(m.id, setTimeout(reply, m.samples.length > 100000 ? 5000 : 5));
    });
    parentPort.postMessage({ type: 'ready' });
}
`;

let root: string;
beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-voice-'));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const fakeTranscriber = () => ({
    run: jest.fn(async () => ({ text: 'hello', seconds: 3.5 })),
    load: jest.fn(async () => undefined),
    unload: jest.fn(async () => undefined),
});

function service(options: { fetch?: typeof fetch; device?: typeof good; dir?: string; stallMs?: number } = {}) {
    const transcriber = fakeTranscriber();
    const dir = options.dir ?? path.join(root, 'voice-models', 'm');
    const voice = new VoiceService({
        dir,
        model: MODEL,
        transcriber,
        device: async () => (options.device ?? good)(),
        download: { fetch: options.fetch ?? serve(), url: f => f.path, stallMs: options.stallMs },
    });
    return { voice, transcriber, dir };
}

const downloaded = async (s: ReturnType<typeof service>) => {
    await s.voice.startDownload();
    await s.voice.downloader.settled();
    return s.voice.status();
};

describe('the pinned model', () => {
    it('is the quantized Whisper small of the test kit', () => {
        expect(VOICE_MODEL.revision).toBe('2d67713f236afa48a18992566e7647f6ca848e13');
        expect(downloadBytes(VOICE_MODEL)).toBe(250148412);
    });
});

describe('the device check', () => {
    it('warns about little memory or few processors, and needs free space', () => {
        const base = { totalMemoryBytes: 16 * 2 ** 30, freeDiskBytes: 100e9, processors: 8 };
        expect(judgeDevice(base)).toMatchObject({ weak: false, enoughDisk: true });
        expect(judgeDevice({ ...base, totalMemoryBytes: 7.7 * 2 ** 30 }).weak).toBe(false);
        expect(judgeDevice({ ...base, totalMemoryBytes: 4 * 2 ** 30 }).weak).toBe(true);
        expect(judgeDevice({ ...base, processors: 2 }).weak).toBe(true);
        expect(judgeDevice({ ...base, freeDiskBytes: REQUIRED_DISK_BYTES - 1 }).enoughDisk).toBe(false);
    });
});

describe('the download', () => {
    it('installs the files once every one matches its hash', async () => {
        const s = service();
        expect((await s.voice.status()).state).toBe('not_installed');
        const status = await downloaded(s);
        expect(status.state).toBe('installed');
        expect(status.speed).toBeNull();
        expect(hasModelFiles(s.dir, MODEL)).toBe(true);
        await expect(verifyVoiceModel(s.dir, MODEL)).resolves.toBeUndefined();
        expect(fs.existsSync(`${s.dir}.partial`)).toBe(false);
    });

    it('refuses to start without the disk space', async () => {
        const s = service({ device: () => judgeDevice({ totalMemoryBytes: 16e9, freeDiskBytes: 1000, processors: 8 }) });
        await expect(s.voice.startDownload()).rejects.toMatchObject({ code: 'voice_no_space' });
    });

    it('installs nothing from a file that does not match its hash', async () => {
        const s = service({ fetch: serve((name, data) => (name.endsWith('decoder.onnx') ? Buffer.alloc(data.length, 9) : data)) });
        const status = await downloaded(s);
        expect(status).toMatchObject({ state: 'failed', error: 'corrupt' });
        expect(fs.existsSync(s.dir)).toBe(false);
        expect(fs.existsSync(`${s.dir}.partial`)).toBe(false);
    });

    it('says how far it got when the connection is lost, and can be tried again', async () => {
        let lost = true;
        const request = (async (url: string) => {
            if (lost && url.endsWith('decoder.onnx')) throw new TypeError('fetch failed');
            return new Response(new Uint8Array(contents[url]));
        }) as unknown as typeof fetch;
        const s = service({ fetch: request });
        const failed = await downloaded(s);
        expect(failed).toMatchObject({ state: 'failed', error: 'connection', receivedBytes: 3014 });
        lost = false;
        expect((await downloaded(s)).state).toBe('installed');
    });

    const hanging = (async (_url: string, init?: RequestInit) =>
        new Response(
            new ReadableStream({
                start(controller) {
                    controller.enqueue(new Uint8Array(4));
                    init?.signal?.addEventListener('abort', () => controller.error(new Error('aborted')));
                },
            })
        )) as unknown as typeof fetch;

    it('removes what arrived when cancelled', async () => {
        const s = service({ fetch: hanging });
        expect((await s.voice.startDownload()).state).toBe('downloading');
        const status = await s.voice.cancelDownload();
        expect(status).toMatchObject({ state: 'not_installed', error: null, receivedBytes: 0 });
        expect(fs.existsSync(`${s.dir}.partial`)).toBe(false);
    });

    it('gives up on a connection that stops sending', async () => {
        const s = service({ fetch: hanging, stallMs: 50 });
        expect(await downloaded(s)).toMatchObject({ state: 'failed', error: 'connection' });
    });

    it('removes what an earlier run left half downloaded', async () => {
        const s = service();
        fs.mkdirSync(`${s.dir}.partial`, { recursive: true });
        await s.voice.status();
        expect(fs.existsSync(`${s.dir}.partial`)).toBe(false);
    });
});

describe('with the model on this computer', () => {
    it('times the speed test and keeps the result', async () => {
        const s = service();
        await downloaded(s);
        await expect(s.voice.speedTest()).resolves.toEqual({ seconds: 3.5, rating: 'good' });
        expect((await s.voice.status()).speed).toEqual({ seconds: 3.5, rating: 'good' });
        expect(s.transcriber.load).toHaveBeenCalled();
    });

    it('turns speech into text', async () => {
        const s = service();
        await downloaded(s);
        await expect(s.voice.transcribe(speech(2))).resolves.toEqual({ text: 'hello', heard: true });
    });

    it('never gives silent audio to the model', async () => {
        const s = service();
        await downloaded(s);
        await expect(s.voice.transcribe(Buffer.alloc(64000))).resolves.toEqual({ text: '', heard: false });
        expect(s.transcriber.run).not.toHaveBeenCalled();
    });

    it('refuses audio that is too long or cut in the middle of a sample', async () => {
        const s = service();
        await downloaded(s);
        await expect(s.voice.transcribe(Buffer.alloc(63 * 32000))).rejects.toMatchObject({ code: 'voice_bad_audio' });
        await expect(s.voice.transcribe(Buffer.alloc(3))).rejects.toMatchObject({ code: 'voice_bad_audio' });
    });

    it('deletes what it downloaded and nothing else', async () => {
        const s = service();
        await downloaded(s);
        await s.voice.speedTest();
        fs.writeFileSync(path.join(s.dir, 'mine.txt'), 'kept');
        expect((await s.voice.deleteModel()).state).toBe('not_installed');
        expect(fs.readdirSync(s.dir)).toEqual(['mine.txt']);
        expect(s.transcriber.unload).toHaveBeenCalled();
    });

    it('refuses to work without the model', async () => {
        const s = service();
        await expect(s.voice.transcribe(speech(1))).rejects.toMatchObject({ code: 'voice_not_installed' });
        await expect(s.voice.speedTest()).rejects.toMatchObject({ code: 'voice_not_installed' });
    });
});

describe('the worker', () => {
    let workerFile: string;
    beforeEach(() => {
        workerFile = path.join(root, 'worker.js');
        fs.writeFileSync(workerFile, FAKE_WORKER);
    });
    const transcriber = (modelDir = '/m', idleMs = 60_000) =>
        new Transcriber({ modelDir, model: MODEL, idleMs, workerFile });
    const job = (length = 10) => ({ type: 'transcribe' as const, samples: new Float32Array(length) });

    it('starts at the first request and is unloaded once idle', async () => {
        const t = transcriber('/m', 30);
        expect(t.loaded).toBe(false);
        await expect(t.run(job())).resolves.toMatchObject({ text: '10 samples' });
        expect(t.loaded).toBe(true);
        await new Promise(resolve => setTimeout(resolve, 300));
        expect(t.loaded).toBe(false);
        await expect(t.run(job(20))).resolves.toMatchObject({ text: '20 samples' });
        await t.unload();
    });

    it('cancels a request', async () => {
        const t = transcriber();
        const gone = new AbortController();
        const running = t.run(job(200_000), gone.signal);
        setTimeout(() => gone.abort(), 200);
        await expect(running).rejects.toMatchObject({ code: 'cancelled' });
        await t.unload();
    });

    it('says when the model cannot be loaded, and tries again the next time', async () => {
        const t = transcriber('/broken');
        await expect(t.run(job())).rejects.toMatchObject({ code: 'load_failed' });
        await expect(t.run(job())).rejects.toMatchObject({ code: 'load_failed' });
    });
});

/**
 * The real model in the real worker, only when a folder with its files is named: nothing is downloaded. It checks that
 * the pieces fit, not how well speech is heard (that is unverified, docs/voice-input.md).
 */
const realModel = process.env.DOZU_VOICE_MODEL_DIR;
(realModel ? describe : describe.skip)('with the real model', () => {
    it('loads, times a clip, unloads', async () => {
        const t = new Transcriber({ modelDir: realModel!, model: VOICE_MODEL });
        const sound = Float32Array.from({ length: 160000 }, (_, i) => 0.2 * Math.sin(i / 11));
        await t.load();
        const result = await t.run({ type: 'benchmark', samples: sound, steps: 30 });
        process.stdout.write(`speed test: ${result.seconds.toFixed(2)} s for a 10 s clip\n`);
        await expect(t.run({ type: 'transcribe', samples: sound.subarray(0, 32000) })).resolves.toHaveProperty('text');
        await t.unload();
        expect(t.loaded).toBe(false);
    }, 120_000);
});
