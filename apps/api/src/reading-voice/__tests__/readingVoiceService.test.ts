import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { judgeDevice } from '../../voice/device';
import { hasModelFiles, ModelManifest } from '../../voice/model';
import { READING_VOICE_MODEL, ReadingVoiceModel } from '../model';
import { MAX_TEXT_CHARS, parseSpeechRequest, ratingOf, ReadingVoiceService, SPEED_TEST_TEXT } from '../service';
import { SpeakerError } from '../speaker';

/** A made-up model of three small files: nothing is downloaded and no model is run. */
const contents: Record<string, Buffer> = {
    'onnx/tts.json': Buffer.from('{"small":true}'),
    'onnx/net.onnx': Buffer.alloc(3000, 1),
    'LICENSE': Buffer.from('licence'),
};
const sha = (name: string, data: Buffer) =>
    name.endsWith('.onnx') ? createHash('sha256').update(data).digest('hex') : createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
const MODEL: ReadingVoiceModel = {
    ...(READING_VOICE_MODEL as ModelManifest),
    onnxRuntime: READING_VOICE_MODEL.onnxRuntime,
    files: Object.entries(contents).map(([name, data]) => ({ path: name, bytes: data.length, hash: sha(name, data) })),
};

const good = () => judgeDevice({ totalMemoryBytes: 16 * 2 ** 30, freeDiskBytes: 100e9, processors: 8 }, 700e6);
const serve = (change: (name: string, data: Buffer) => Buffer = (_, d) => d) =>
    (async (url: string) => new Response(new Uint8Array(change(url, contents[url])))) as unknown as typeof fetch;

let root: string;
beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-reading-'));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

/** What the model is said to have made: a second of sound, in 0.3 s. */
const fakeSpeaker = (options: { seconds?: number; samples?: number; fail?: Error } = {}) => ({
    speak: jest.fn(async (..._args: unknown[]) => {
        if (options.fail) throw options.fail;
        return { samples: new Float32Array(options.samples ?? 22050).fill(0.25), sampleRate: 22050, seconds: options.seconds ?? 0.3 };
    }),
    load: jest.fn(async () => undefined),
    unload: jest.fn(async () => undefined),
});

function service(options: { fetch?: typeof fetch; device?: typeof good; speaker?: ReturnType<typeof fakeSpeaker>; log?: (line: string) => void } = {}) {
    const speaker = options.speaker ?? fakeSpeaker();
    const dir = path.join(root, 'voice-models', 'reading');
    const reading = new ReadingVoiceService({
        dir,
        model: MODEL,
        speaker,
        device: async () => (options.device ?? good)(),
        download: { fetch: options.fetch ?? serve(), url: f => f.path },
        log: options.log,
    });
    return { reading, speaker, dir };
}

const downloaded = async (s: ReturnType<typeof service>) => {
    await s.reading.startDownload();
    await s.reading.downloader.settled();
    return s.reading.status();
};

const body = { text: 'Hello there', language: 'en', voice: 'F1' };

describe('the status', () => {
    it('has the shape voice input has, with what this model needs', async () => {
        const status = await service().reading.status();
        expect(status).toEqual({
            state: 'not_installed',
            model: {
                name: 'Supertonic 3',
                downloadBytes: contents['onnx/tts.json'].length + 3000 + 7,
                memoryBytes: 600e6,
                suggestedMemoryBytes: 8 * 2 ** 30,
                requiredDiskBytes: 700e6,
            },
            device: { totalMemoryBytes: 16 * 2 ** 30, freeDiskBytes: 100e9, processors: 8, enoughDisk: true, weak: false },
            receivedBytes: 0,
            error: null,
            speed: null,
        });
    });

    it('needs 700 MB of free disk, where voice input needs 500', async () => {
        const low = () => judgeDevice({ totalMemoryBytes: 16 * 2 ** 30, freeDiskBytes: 600e6, processors: 8 }, 700e6);
        expect((await service({ device: low }).reading.status()).device.enoughDisk).toBe(false);
    });

    it('calls a computer weak by the rule of voice input: below 8 GB of memory or fewer than 4 processors', async () => {
        const weak = () => judgeDevice({ totalMemoryBytes: 4 * 2 ** 30, freeDiskBytes: 100e9, processors: 8 }, 700e6);
        expect((await service({ device: weak }).reading.status()).device.weak).toBe(true);
    });
});

describe('the download', () => {
    it('installs the files once every one matches its hash', async () => {
        const s = service();
        const status = await downloaded(s);
        expect(status.state).toBe('installed');
        expect(hasModelFiles(s.dir, MODEL)).toBe(true);
        expect(fs.existsSync(`${s.dir}.partial`)).toBe(false);
    });

    it('refuses to start without the disk space', async () => {
        const s = service({ device: () => judgeDevice({ totalMemoryBytes: 16e9, freeDiskBytes: 650e6, processors: 8 }, 700e6) });
        await expect(s.reading.startDownload()).rejects.toMatchObject({ code: 'reading_voice_no_space' });
    });

    it('installs nothing from a file that does not match its hash', async () => {
        const s = service({ fetch: serve((name, data) => (name === 'onnx/net.onnx' ? Buffer.alloc(data.length, 9) : data)) });
        expect(await downloaded(s)).toMatchObject({ state: 'failed', error: 'corrupt' });
        expect(fs.existsSync(s.dir)).toBe(false);
        expect(fs.existsSync(`${s.dir}.partial`)).toBe(false);
    });

    it('removes what arrived when cancelled', async () => {
        const hanging = (async (_url: string, init?: RequestInit) =>
            new Response(
                new ReadableStream({
                    start(controller) {
                        controller.enqueue(new Uint8Array(4));
                        init?.signal?.addEventListener('abort', () => controller.error(new Error('aborted')));
                    },
                })
            )) as unknown as typeof fetch;
        const s = service({ fetch: hanging });
        expect((await s.reading.startDownload()).state).toBe('downloading');
        expect(await s.reading.cancelDownload()).toMatchObject({ state: 'not_installed', error: null, receivedBytes: 0 });
        expect(fs.existsSync(`${s.dir}.partial`)).toBe(false);
    });

    it('logs what failed and says it is the reading voice, never more than a file', async () => {
        const lines: string[] = [];
        const s = service({ fetch: (async () => new Response('', { status: 503 })) as unknown as typeof fetch, log: line => lines.push(line) });
        await downloaded(s);
        expect(lines).toEqual(['reading voice download failed: 503 for onnx/tts.json']);
    });
});

describe('the speed test', () => {
    it('makes one fixed sentence of 14 words with the first female voice and times it without the load', async () => {
        const speaker = fakeSpeaker({ seconds: 0.3, samples: 22050 });
        const s = service({ speaker });
        await downloaded(s);
        expect(SPEED_TEST_TEXT.split(/\s+/)).toHaveLength(14);
        // 0.3 s to make a sound of 1 s
        await expect(s.reading.speedTest()).resolves.toEqual({ seconds: 0.3, rating: 'good' });
        expect(speaker.speak).toHaveBeenCalledWith({ text: SPEED_TEST_TEXT, language: 'en', voice: 'F1' }, 'now', undefined);
        expect(speaker.load.mock.invocationCallOrder[0]).toBeLessThan(speaker.speak.mock.invocationCallOrder[0]);
        expect((await s.reading.status()).speed).toEqual({ seconds: 0.3, rating: 'good' });
        expect(fs.existsSync(path.join(s.dir, 'speed.json'))).toBe(true);
    });

    it.each([
        [0.6, 1, 'good'],
        [0.61, 1, 'fair'],
        [1, 1, 'fair'],
        [1.01, 1, 'slow'],
        [3, 6, 'good'],
        [7, 6, 'slow'],
    ])('rates %s s to make %s s of sound as %s', (made, sound, rating) => {
        expect(ratingOf(made, sound)).toBe(rating);
    });

    it('needs the model', async () => {
        await expect(service().reading.speedTest()).rejects.toMatchObject({ code: 'reading_voice_not_installed' });
    });
});

describe('loading ahead', () => {
    it('starts loading and answers at once with the status', async () => {
        const s = service();
        await downloaded(s);
        let loaded = false;
        s.speaker.load.mockImplementation(() => new Promise<undefined>(resolve => setTimeout(() => ((loaded = true), resolve(undefined)), 100)));
        const status = await s.reading.load();
        expect(status.state).toBe('installed');
        expect(s.speaker.load).toHaveBeenCalledTimes(1);
        expect(loaded).toBe(false);
    });

    it('does nothing when the voice is not installed', async () => {
        const s = service();
        expect((await s.reading.load()).state).toBe('not_installed');
        expect(s.speaker.load).not.toHaveBeenCalled();
    });

    it('keeps a load that failed to itself: it is a log line and the next speech request says so', async () => {
        const lines: string[] = [];
        const s = service({ log: line => lines.push(line) });
        await downloaded(s);
        s.speaker.load.mockRejectedValueOnce(new SpeakerError('load_failed', 'no model'));
        await expect(s.reading.load()).resolves.toMatchObject({ state: 'installed' });
        await new Promise(resolve => setImmediate(resolve));
        expect(lines).toEqual(['reading voice could not be loaded: no model']);
    });
});

describe('speech', () => {
    it('is a WAV at the rate of the model, and one weight for every word of the text', async () => {
        const s = service();
        await downloaded(s);
        const { wav, weights } = await s.reading.speak({ ...body, text: '  Hello   there, friend ' });
        expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
        expect(wav.readUInt32LE(24)).toBe(22050);
        expect(wav).toHaveLength(44 + 22050 * 2);
        expect(weights).toEqual([5, 5, 6]);
    });

    it('passes the priority and the caller to the queue, and the text trimmed', async () => {
        const s = service();
        await downloaded(s);
        const gone = new AbortController();
        await s.reading.speak({ ...body, text: ' Bonjour ', language: 'vi', voice: 'M2', priority: 'ahead' }, gone.signal);
        expect(s.speaker.speak).toHaveBeenCalledWith({ text: 'Bonjour', language: 'vi', voice: 'M2' }, 'ahead', gone.signal);
    });

    it('is a request for the sentence needed now unless it says otherwise', async () => {
        const s = service();
        await downloaded(s);
        await s.reading.speak(body);
        expect(s.speaker.speak.mock.calls[0][1]).toBe('now');
    });

    it('needs the model', async () => {
        await expect(service().reading.speak(body)).rejects.toMatchObject({ code: 'reading_voice_not_installed' });
    });

    it('checks the request before anything else', async () => {
        await expect(service().reading.speak({ ...body, voice: 'X' })).rejects.toMatchObject({ code: 'reading_voice_bad_request' });
    });

    it('keeps the errors of the queue as they are', async () => {
        const s = service({ speaker: fakeSpeaker({ fail: new SpeakerError('failed', 'the worker stopped') }) });
        await downloaded(s);
        await expect(s.reading.speak(body)).rejects.toMatchObject({ code: 'failed' });
    });
});

describe('what the text never goes into', () => {
    const SECRET = 'my secret diary entry';

    it('the log, or the message of an error, whatever happens', async () => {
        const lines: string[] = [];
        const speaker = fakeSpeaker({ fail: new SpeakerError('failed', 'The reading voice worker stopped: exit code 3') });
        const s = service({ speaker, log: line => lines.push(line) });
        await downloaded(s);
        const failures: string[] = [];
        for (const request of [{ ...body, text: SECRET }, { ...body, text: SECRET, voice: 'nobody' }, { ...body, text: SECRET, language: 'fr' }, { ...body, text: SECRET.repeat(100) }]) {
            await s.reading.speak(request).catch((e: Error) => failures.push(e.message));
        }
        await s.reading.speedTest().catch((e: Error) => failures.push(e.message));
        expect(failures).toHaveLength(5);
        expect([...lines, ...failures].join('\n')).not.toContain('secret');
    });
});

describe('deleting', () => {
    it('removes what it downloaded and the speed, unloads the model, and nothing else', async () => {
        const s = service();
        await downloaded(s);
        await s.reading.speedTest();
        fs.writeFileSync(path.join(s.dir, 'mine.txt'), 'kept');
        expect((await s.reading.deleteModel()).state).toBe('not_installed');
        expect(fs.readdirSync(s.dir)).toEqual(['mine.txt']);
        expect(s.speaker.unload).toHaveBeenCalled();
    });

    it('also stops a download that is running', async () => {
        const hanging = (async (_url: string, init?: RequestInit) =>
            new Response(
                new ReadableStream({
                    start(controller) {
                        controller.enqueue(new Uint8Array(4));
                        init?.signal?.addEventListener('abort', () => controller.error(new Error('aborted')));
                    },
                })
            )) as unknown as typeof fetch;
        const s = service({ fetch: hanging });
        await s.reading.startDownload();
        expect((await s.reading.deleteModel()).state).toBe('not_installed');
    });
});

describe('the request', () => {
    const bad = (value: unknown) => expect(() => parseSpeechRequest(value)).toThrow(expect.objectContaining({ code: 'reading_voice_bad_request' }));

    it('is text, a language, a voice and, if it wants, a priority', () => {
        expect(parseSpeechRequest({ text: ' Hi ', language: 'vi', voice: 'M1' })).toEqual({ text: 'Hi', language: 'vi', voice: 'M1', priority: 'now' });
        expect(parseSpeechRequest({ text: 'Hi', language: 'en', voice: 'F2', priority: 'ahead' }).priority).toBe('ahead');
        expect(parseSpeechRequest({ text: 'Hi', language: 'en', voice: 'F1', other: 1 })).toMatchObject({ text: 'Hi' });
    });

    it('takes 1 to 2000 characters after trimming', () => {
        expect(parseSpeechRequest({ ...body, text: 'x'.repeat(MAX_TEXT_CHARS) }).text).toHaveLength(MAX_TEXT_CHARS);
        expect(parseSpeechRequest({ ...body, text: ` ${'x'.repeat(MAX_TEXT_CHARS)} ` }).text).toHaveLength(MAX_TEXT_CHARS);
        bad({ ...body, text: 'x'.repeat(MAX_TEXT_CHARS + 1) });
        bad({ ...body, text: '' });
        bad({ ...body, text: ' \n\t ' });
    });

    it.each([
        ['nothing', undefined],
        ['null', null],
        ['a list', []],
        ['a string', 'Hello'],
        ['text that is not a string', { ...body, text: 5 }],
        ['no text', { language: 'en', voice: 'F1' }],
        ['a language it does not read', { ...body, language: 'fr' }],
        ['no language', { text: 'Hi', voice: 'F1' }],
        ['a voice it does not have', { ...body, voice: 'F3' }],
        ['a voice in lower case', { ...body, voice: 'f1' }],
        ['no voice', { text: 'Hi', language: 'en' }],
        ['a priority it does not know', { ...body, priority: 'later' }],
    ])('refuses %s', (_name, value) => bad(value));
});
