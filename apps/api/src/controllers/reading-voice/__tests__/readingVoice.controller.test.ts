import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import cors from 'cors';
import express from 'express';
import { handleError } from '@/core/error';
import { asyncHandler } from '@/middleware/handler/handler.v2';
import { ReadingVoiceError } from '@/reading-voice/service';
import { SpeakerError } from '@/reading-voice/speaker';

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

const service = {
    status: jest.fn(),
    startDownload: jest.fn(),
    cancelDownload: jest.fn(),
    deleteModel: jest.fn(),
    speedTest: jest.fn(),
    load: jest.fn(),
    speak: jest.fn(),
};
jest.mock('@/reading-voice', () => ({ readingVoiceService: service }));

let server: Server;
let base: string;

beforeAll(async () => {
    const c = await import('@/controllers/reading-voice/readingVoice.controller');
    const app = express();
    app.use(cors({ origin: 'http://localhost:3000', credentials: true }));
    app.use(express.json({ limit: '10mb' }));
    const h = asyncHandler;
    app.get('/status', h(c.getReadingVoiceStatus));
    app.post('/download', h(c.startReadingVoiceDownload));
    app.delete('/download', h(c.cancelReadingVoiceDownload));
    app.delete('/model', h(c.deleteReadingVoiceModel));
    app.post('/speed-test', h(c.testReadingVoiceSpeed));
    app.post('/load', h(c.loadReadingVoice));
    app.post('/speech', h(c.speakReadingVoice));
    app.use(handleError);
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise(resolve => server.close(resolve)));

const post = (path: string, body: unknown, init: RequestInit = {}) =>
    fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' }, body: JSON.stringify(body), ...init });

describe('the routes that answer with JSON', () => {
    const status = { state: 'installed' };
    it.each([
        ['GET', '/status', 'status'],
        ['POST', '/download', 'startDownload'],
        ['DELETE', '/download', 'cancelDownload'],
        ['DELETE', '/model', 'deleteModel'],
        ['POST', '/speed-test', 'speedTest'],
        ['POST', '/load', 'load'],
    ] as const)('%s %s gives what the service gives, in the usual envelope', async (method, path, call) => {
        service[call].mockResolvedValue(status);
        const res = await fetch(`${base}${path}`, { method });
        expect(res.status).toBe(200);
        expect(await res.json()).toMatchObject({ status: 'success', code: 200, data: status });
        expect(service[call]).toHaveBeenCalledTimes(1);
    });
});

describe('POST /speech', () => {
    it('answers with the sound and the weight of each word, and lets another origin read them', async () => {
        const wav = Buffer.from('RIFF....WAVE');
        service.speak.mockResolvedValue({ wav, weights: [3, 26, 1] });
        const request = { text: 'Năm 2024 ?', language: 'vi', voice: 'F1', priority: 'ahead' };
        const res = await post('/speech', request);
        expect(res.status).toBe(200);
        expect(res.headers.get('content-type')).toBe('audio/wav');
        expect(res.headers.get('x-speech-weights')).toBe('3,26,1');
        expect(res.headers.get('access-control-expose-headers')).toBe('X-Speech-Weights');
        // the cors middleware still lets the page of the web dev server in
        expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
        expect(res.headers.get('content-length')).toBe(String(wav.length));
        expect(Buffer.from(await res.arrayBuffer()).equals(wav)).toBe(true);
        expect(service.speak).toHaveBeenCalledWith(request, expect.any(AbortSignal));
    });

    it.each([
        [new ReadingVoiceError('reading_voice_not_installed', 'not downloaded'), 409, 'reading_voice_not_installed'],
        [new ReadingVoiceError('reading_voice_no_space', 'no space'), 409, 'reading_voice_no_space'],
        [new ReadingVoiceError('reading_voice_bad_request', 'bad'), 400, 'reading_voice_bad_request'],
        [new SpeakerError('load_failed', 'no model'), 503, 'reading_voice_load_failed'],
        [new SpeakerError('failed', 'worker stopped'), 503, 'reading_voice_failed'],
        [new SpeakerError('cancelled', 'Cancelled'), 409, 'reading_voice_cancelled'],
    ])('answers %s with %s and the error code %s', async (error, code, errorCode) => {
        service.speak.mockRejectedValue(error);
        const res = await post('/speech', { text: 'x', language: 'en', voice: 'F1' });
        expect(res.status).toBe(code);
        expect(res.headers.get('content-type')).toContain('application/json');
        expect(await res.json()).toMatchObject({ code, errorCode, message: error.message });
    });

    it('answers JSON that is not JSON with a bad request, and never echoes the body', async () => {
        const res = await fetch(`${base}/speech`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"text": "my secret' });
        expect(res.status).toBe(400);
        expect(JSON.stringify(await res.json())).not.toContain('secret');
    });

    it('stops the work when the page closes the connection before the sound is sent', async () => {
        let signal!: AbortSignal;
        const seen = new Promise<void>(resolve => {
            service.speak.mockImplementation((_body: unknown, s: AbortSignal) => {
                signal = s;
                resolve();
                return new Promise(() => undefined);
            });
        });
        const leave = new AbortController();
        const sent = post('/speech', { text: 'x', language: 'en', voice: 'F1' }, { signal: leave.signal }).catch(() => undefined);
        await seen;
        expect(signal.aborted).toBe(false);
        leave.abort();
        await sent;
        await new Promise(resolve => setTimeout(resolve, 100));
        expect(signal.aborted).toBe(true);
    });

    it('writes nothing to the error log when the caller left: a cancelled request is normal', async () => {
        const logger = (await import('@/utils/logger')).default;
        (logger.error as jest.Mock).mockClear();
        const seen = new Promise<AbortSignal>(resolve => {
            service.speak.mockImplementation((_body: unknown, s: AbortSignal) => {
                resolve(s);
                return new Promise((_ok, fail) => s.addEventListener('abort', () => fail(new SpeakerError('cancelled', 'Cancelled'))));
            });
        });
        const leave = new AbortController();
        const sent = post('/speech', { text: 'x', language: 'en', voice: 'F1' }, { signal: leave.signal }).catch(() => undefined);
        await seen;
        leave.abort();
        await sent;
        await new Promise(resolve => setTimeout(resolve, 150));
        expect(logger.error).not.toHaveBeenCalled();
    });

    it('still logs a failure when the caller is there', async () => {
        const logger = (await import('@/utils/logger')).default;
        (logger.error as jest.Mock).mockClear();
        service.speak.mockRejectedValue(new SpeakerError('failed', 'Broken'));
        const res = await post('/speech', { text: 'x', language: 'en', voice: 'F1' });
        expect(res.status).toBe(503);
        expect(logger.error).toHaveBeenCalled();
    });

    it('does not stop the work of a request that was answered', async () => {
        let signal!: AbortSignal;
        service.speak.mockImplementation(async (_body: unknown, s: AbortSignal) => {
            signal = s;
            return { wav: Buffer.from('RIFF'), weights: [1] };
        });
        await (await post('/speech', { text: 'x', language: 'en', voice: 'F1' })).arrayBuffer();
        await new Promise(resolve => setTimeout(resolve, 50));
        expect(signal.aborted).toBe(false);
    });
});
