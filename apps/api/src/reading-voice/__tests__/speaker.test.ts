import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { READING_VOICE_MODEL } from '../model';
import { Speaker } from '../speaker';

/**
 * Stands in for speaker.worker: no model, no ONNX Runtime. It answers with the text it was given (as character codes),
 * so a test can read the order in which requests were made, and it complains if two run at the same time.
 */
const FAKE_WORKER = `
const { parentPort, workerData } = require('node:worker_threads');
if (workerData.modelDir.includes('broken')) {
    parentPort.postMessage({ type: 'load-error', message: 'no model' });
} else {
    let active = 0;
    const timers = new Map();
    parentPort.on('message', m => {
        if (m.type === 'close') return parentPort.postMessage({ type: 'closed' });
        if (m.type === 'cancel') {
            const timer = timers.get(m.id);
            if (!timer) return;
            clearTimeout(timer);
            timers.delete(m.id);
            active--;
            return parentPort.postMessage({ type: 'error', id: m.id, message: 'Cancelled', cancelled: true });
        }
        if (active > 0) return parentPort.postMessage({ type: 'error', id: m.id, message: 'two at a time', cancelled: false });
        if (m.request.text === 'crash') process.exit(3);
        active++;
        const text = m.request.text;
        timers.set(m.id, setTimeout(() => {
            timers.delete(m.id);
            active--;
            parentPort.postMessage({ type: 'result', id: m.id, samples: Float32Array.from([...text].map(c => c.charCodeAt(0))), sampleRate: 8000, seconds: 0.5 });
        }, text.startsWith('slow') ? 150 : 5));
    });
    parentPort.postMessage({ type: 'ready' });
}
`;

let root: string;
let workerFile: string;
beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-speaker-'));
    workerFile = path.join(root, 'worker.js');
    fs.writeFileSync(workerFile, FAKE_WORKER);
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const speaker = (modelDir = '/m', idleMs = 60_000) => new Speaker({ modelDir, model: READING_VOICE_MODEL, idleMs, workerFile });
const say = (s: Speaker, text: string, priority: 'now' | 'ahead' = 'now', signal?: AbortSignal) =>
    s.speak({ text, language: 'en', voice: 'F1' }, priority, signal);
const textOf = (sound: { samples: Float32Array }) => String.fromCharCode(...sound.samples);
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

describe('loading and unloading', () => {
    it('starts at the first request and is unloaded once idle', async () => {
        const s = speaker('/m', 30);
        expect(s.loaded).toBe(false);
        const sound = await say(s, 'hello');
        expect(textOf(sound)).toBe('hello');
        expect(sound).toMatchObject({ sampleRate: 8000, seconds: 0.5 });
        expect(s.loaded).toBe(true);
        await wait(300);
        expect(s.loaded).toBe(false);
        expect(textOf(await say(s, 'again'))).toBe('again');
        await s.unload();
    });

    it('loads without a request, and unloads when none comes', async () => {
        const s = speaker('/m', 30);
        await s.load();
        expect(s.loaded).toBe(true);
        await wait(300);
        expect(s.loaded).toBe(false);
    });

    it('does not unload while it is making something', async () => {
        const s = speaker('/m', 30);
        const sound = await say(s, 'slow one');
        expect(textOf(sound)).toBe('slow one');
        const running = say(s, 'slow two');
        await wait(100);
        expect(s.loaded).toBe(true);
        await running;
        await s.unload();
    });

    it('says when the model cannot be loaded, tells everyone waiting, and tries again the next time', async () => {
        const s = speaker('/broken');
        const results = await Promise.allSettled([say(s, 'a'), say(s, 'b')]);
        expect(results.map(r => r.status)).toEqual(['rejected', 'rejected']);
        for (const r of results) expect((r as PromiseRejectedResult).reason).toMatchObject({ code: 'load_failed' });
        await expect(say(s, 'c')).rejects.toMatchObject({ code: 'load_failed' });
    });

    it('cancels what is waiting when it is unloaded', async () => {
        const s = speaker();
        const outcomes = [say(s, 'slow first'), say(s, 'second')].map(p => p.then(() => 'made', (e: { code: string }) => e.code));
        await wait(50);
        await s.unload();
        expect(await Promise.all(outcomes)).toEqual(['cancelled', 'cancelled']);
        expect(s.loaded).toBe(false);
    });

    it('reports a worker that stops in the middle of a request, and the next request starts a new one', async () => {
        const s = speaker();
        await expect(say(s, 'crash')).rejects.toMatchObject({ code: 'failed' });
        expect(textOf(await say(s, 'fine'))).toBe('fine');
        await s.unload();
    });
});

describe('the queue', () => {
    it('makes one request at a time', async () => {
        const s = speaker();
        const all = await Promise.all(['a', 'b', 'c', 'd', 'e'].map(t => say(s, t, 'ahead')));
        expect(all.map(textOf)).toEqual(['a', 'b', 'c', 'd', 'e']);
        await s.unload();
    });

    it("serves 'now' before 'ahead', and each in the order it was asked", async () => {
        const s = speaker();
        const order: string[] = [];
        const track = (t: string, p: 'now' | 'ahead') => say(s, t, p).then(() => order.push(t));
        const running = track('slow running', 'ahead');
        await wait(30);
        const rest = [track('ahead 1', 'ahead'), track('ahead 2', 'ahead'), track('now 1', 'now'), track('ahead 3', 'ahead'), track('now 2', 'now')];
        await Promise.all([running, ...rest]);
        expect(order).toEqual(['slow running', 'now 1', 'now 2', 'ahead 1', 'ahead 2', 'ahead 3']);
        await s.unload();
    });

    it('lets a request that is waiting leave the queue at once when its caller is gone, and never makes it', async () => {
        const s = speaker();
        const order: string[] = [];
        const running = say(s, 'slow running', 'ahead').then(() => order.push('running'));
        await wait(30);
        const gone = new AbortController();
        const prefetch = say(s, 'prefetch', 'ahead', gone.signal);
        const needed = say(s, 'needed', 'now').then(() => order.push('needed'));
        expect(s.waiting).toBe(2);
        gone.abort();
        // out of the queue in the same moment, not when its turn would have come
        expect(s.waiting).toBe(1);
        await expect(prefetch).rejects.toMatchObject({ code: 'cancelled' });
        await Promise.all([running, needed]);
        expect(order).toEqual(['running', 'needed']);
        await s.unload();
    });

    it('stops a request that is being made when its caller is gone, and goes on with the next', async () => {
        const s = speaker();
        const gone = new AbortController();
        const prefetch = say(s, 'slow prefetch', 'ahead', gone.signal);
        const needed = say(s, 'needed', 'now');
        await wait(40);
        const before = Date.now();
        gone.abort();
        await expect(prefetch).rejects.toMatchObject({ code: 'cancelled' });
        expect(Date.now() - before).toBeLessThan(100);
        expect(textOf(await needed)).toBe('needed');
        await s.unload();
    });

    it('does not even ask the model for a request whose caller left before it arrived', async () => {
        const s = speaker();
        const gone = new AbortController();
        gone.abort();
        await expect(say(s, 'late', 'now', gone.signal)).rejects.toMatchObject({ code: 'cancelled' });
        expect(s.loaded).toBe(false);
    });

    it('leaves one that is being loaded for when the model is ready, if its caller left meanwhile', async () => {
        const s = speaker();
        const gone = new AbortController();
        const first = say(s, 'first', 'now', gone.signal);
        gone.abort();
        await expect(first).rejects.toMatchObject({ code: 'cancelled' });
        expect(textOf(await say(s, 'second'))).toBe('second');
        await s.unload();
    });
});
