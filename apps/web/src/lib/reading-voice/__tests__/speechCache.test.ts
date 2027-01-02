import { describe, expect, it, vi } from 'vitest';
import { createSpeechCache } from '../speechCache';
import { SpeechError, type Clip, type ReadingApi, type SpeechReply, type SpeechRequest } from '../reading.types';
import { wavSeconds } from '../wav';

/** A WAV file of silence: 16-bit mono. */
const wav = (seconds: number, rate = 44100): ArrayBuffer => {
    const bytes = Math.round(seconds * rate) * 2;
    const out = new ArrayBuffer(44 + bytes);
    const v = new DataView(out);
    const put = (at: number, s: string) => Array.from(s).forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
    put(0, 'RIFF');
    v.setUint32(4, 36 + bytes, true);
    put(8, 'WAVE');
    put(12, 'fmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    put(36, 'data');
    v.setUint32(40, bytes, true);
    return out;
};

describe('the length of a WAV file', () => {
    it('is read from its header', () => {
        expect(wavSeconds(wav(2.5))).toBeCloseTo(2.5, 3);
        expect(wavSeconds(wav(0.1, 24000))).toBeCloseTo(0.1, 3);
    });
    it('is nothing for what is not a WAV file, and only what arrived for a cut one', () => {
        expect(wavSeconds(new ArrayBuffer(10))).toBeNull();
        expect(wavSeconds(new ArrayBuffer(100))).toBeNull();
        expect(wavSeconds(wav(2).slice(0, 44 + 44100 * 2))).toBeCloseTo(1, 3);
    });
});

interface Call {
    request: SpeechRequest;
    signal: AbortSignal;
    reply: (seconds?: number) => void;
    fail: (error: Error) => void;
}

/** A Local Service that answers when the test says so. */
const service = () => {
    const calls: Call[] = [];
    const api: Pick<ReadingApi, 'speech'> = {
        speech: (request, signal) =>
            new Promise<SpeechReply>((resolve, reject) => {
                const words = request.text.split(/\s+/).filter(Boolean);
                calls.push({
                    request,
                    signal,
                    reply: (seconds = 2) => resolve({ wav: wav(seconds), weights: words.map(() => 4) }),
                    fail: reject,
                });
                signal.addEventListener('abort', () => reject(new SpeechError('cancelled', 'Cancelled')));
            }),
    };
    return { api, calls };
};

const open = (released: string[] = []) => (reply: SpeechReply): Clip => ({
    seconds: wavSeconds(reply.wav) ?? 0,
    weights: reply.weights,
    open: () => {
        throw new Error('not played here');
    },
    release: () => void released.push('x'),
});

const setup = (options: { limit?: number } = {}) => {
    const { api, calls } = service();
    const released: string[] = [];
    const cache = createSpeechCache({ api, language: () => 'vi', voice: () => 'F1', make: open(released), limit: options.limit });
    return { cache, calls, released };
};

describe('the sentences made ahead', () => {
    it('asks for a sentence at once and gives the clip when it is made', async () => {
        const { cache, calls } = setup();
        const clip = cache.need('Một hai ba.');
        expect(calls).toHaveLength(1);
        expect(calls[0].request).toEqual({ text: 'Một hai ba.', language: 'vi', voice: 'F1', priority: 'now' });
        calls[0].reply(1.5);
        expect(await clip).toMatchObject({ seconds: expect.closeTo(1.5, 3), weights: [4, 4, 4] });
    });

    it('makes nothing twice: the same sentence again comes from memory, and asking while it is made joins the request', async () => {
        const { cache, calls } = setup();
        const a = cache.need('Xin chào');
        const b = cache.need('Xin chào');
        expect(calls).toHaveLength(1);
        calls[0].reply();
        expect(await a).toBe(await b);
        expect(await cache.need('Xin chào')).toBe(await a);
        expect(calls).toHaveLength(1);
        expect(cache.peek('Xin chào')).toBe(await a);
    });

    it('keeps the voices and languages apart', async () => {
        const { api, calls } = service();
        let voice: 'F1' | 'M2' = 'F1';
        const cache = createSpeechCache({ api, language: () => 'en', voice: () => voice, make: open() });
        void cache.need('Hello');
        calls[0].reply();
        await cache.need('Hello');
        voice = 'M2';
        void cache.need('Hello');
        expect(calls).toHaveLength(2);
        expect(calls[1].request.voice).toBe('M2');
    });

    it('makes the next sentence ahead, one at a time, after the one that is needed', async () => {
        const { cache, calls } = setup();
        cache.want('one', ['two', 'three']);
        expect(calls.map((c) => [c.request.text, c.request.priority])).toEqual([
            ['one', 'now'],
            ['two', 'ahead'],
        ]);
        calls[1].reply();
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(calls.map((c) => c.request.text)).toEqual(['one', 'two', 'three']);
    });

    it('stops work nobody needs any more, and starts what is needed', () => {
        const { cache, calls } = setup();
        cache.want('one', ['two']);
        cache.want('five', ['six']);
        expect(calls[0].signal.aborted).toBe(true);
        expect(calls[1].signal.aborted).toBe(true);
        expect(calls.slice(2).map((c) => [c.request.text, c.request.priority])).toEqual([
            ['five', 'now'],
            ['six', 'ahead'],
        ]);
    });

    it('keeps a request that is still wanted when the sentence moves on', () => {
        const { cache, calls } = setup();
        cache.want('one', ['two']);
        cache.want('two', ['three']);
        // `one` is over: its request is dropped; `two` goes on where it was and is now the one that is needed
        expect(calls[0].signal.aborted).toBe(true);
        expect(calls[1].signal.aborted).toBe(false);
        expect(calls.map((c) => c.request.text)).toEqual(['one', 'two']);
    });

    it('drops everything when nothing is wanted', () => {
        const { cache, calls } = setup();
        cache.want('one', ['two']);
        cache.want(undefined, []);
        expect(calls.every((c) => c.signal.aborted)).toBe(true);
    });

    it('does not ask again for a sentence it already has', async () => {
        const { cache, calls } = setup();
        void cache.need('one');
        calls[0].reply();
        await cache.need('one');
        cache.want('one', ['two']);
        expect(calls.map((c) => c.request.text)).toEqual(['one', 'two']);
    });

    it('tells the one waiting when the request failed, and asks again the next time', async () => {
        const { cache, calls } = setup();
        const clip = cache.need('one');
        calls[0].fail(new SpeechError('failed', 'down'));
        await expect(clip).rejects.toMatchObject({ failure: 'failed' });
        void cache.need('one');
        expect(calls).toHaveLength(2);
    });

    it('takes a reply that is no sound for a failure', async () => {
        const { api } = service();
        const cache = createSpeechCache({
            api: { speech: async () => ({ wav: new ArrayBuffer(8), weights: [1] }) },
            language: () => 'en',
            voice: () => 'F1',
            make: open(),
        });
        void api;
        await expect(cache.need('x')).rejects.toMatchObject({ failure: 'failed' });
    });

    it('forgets the oldest clip above its limit and frees it, but never one that is wanted', async () => {
        const { cache, calls, released } = setup({ limit: 2 });
        for (const text of ['a', 'b', 'c']) {
            void cache.need(text);
            calls.at(-1)?.reply();
            await cache.need(text);
        }
        expect(cache.peek('a')).toBeUndefined();
        expect(cache.peek('b')).toBeDefined();
        expect(released).toHaveLength(1);
        cache.want('d', ['b']);
        calls.at(-1)?.reply();
        await cache.need('d');
        expect(cache.peek('b')).toBeDefined();
        expect(cache.peek('c')).toBeUndefined();
    });

    it('does not ask for a sentence that was given up until the Learner turns the voice on again', () => {
        const { cache, calls } = setup();
        void cache.need('one');
        cache.abandon('one');
        expect(calls[0].signal.aborted).toBe(true);
        cache.want('one', ['two']);
        expect(calls.map((c) => c.request.text)).toEqual(['one', 'two']);
        cache.forgive();
        cache.want('one', []);
        expect(calls.map((c) => c.request.text)).toEqual(['one', 'two', 'one']);
    });

    it('frees everything when it is closed', async () => {
        const { cache, calls, released } = setup();
        void cache.need('a');
        calls[0].reply();
        await cache.need('a');
        cache.want('b', []);
        cache.close();
        expect(released).toHaveLength(1);
        expect(calls[1].signal.aborted).toBe(true);
    });

    it('can be told a reply arrived for a request that was aborted meanwhile, and ignores it', async () => {
        const { cache, calls } = setup();
        cache.want('one', []);
        cache.want(undefined, []);
        calls[0].reply();
        await Promise.resolve();
        expect(cache.peek('one')).toBeUndefined();
    });

    it('spies: the api is used once per sentence', () => {
        const speech = vi.fn(() => new Promise<SpeechReply>(() => undefined));
        const cache = createSpeechCache({ api: { speech }, language: () => 'en', voice: () => 'F1', make: open() });
        void cache.need('x');
        void cache.need('x');
        expect(speech).toHaveBeenCalledTimes(1);
    });
});

describe('a Local Service that fails', () => {
    const failing = (code: 'failed' | 'not_installed' = 'failed') => {
        const speech = vi.fn(() => Promise.reject(new SpeechError(code, 'no')));
        const failures: string[] = [];
        const cache = createSpeechCache({ api: { speech }, language: () => 'vi', voice: () => 'F1', make: open(), onFailure: (error) => failures.push(error.failure) });
        return { cache, speech, failures };
    };
    const settle = async () => {
        for (let i = 0; i < 20; i++) await Promise.resolve();
    };

    it('is asked once for a sentence made ahead, not again and again', async () => {
        const { cache, speech } = failing();
        cache.want('one', ['two', 'three', 'four']);
        await settle();
        // the sentence told now, and one ahead: each fails once
        expect(speech).toHaveBeenCalledTimes(2);
        cache.want('one', ['two', 'three', 'four']);
        await settle();
        expect(speech).toHaveBeenCalledTimes(2);
    });

    it('is asked once for each sentence as the explanation goes on, and never more', async () => {
        const { cache, speech } = failing();
        const texts = ['a', 'b', 'c', 'd', 'e'];
        texts.forEach((text, i) => {
            cache.want(text, texts.slice(i + 1, i + 2));
        });
        await settle();
        await settle();
        expect(speech.mock.calls.length).toBeLessThanOrEqual(texts.length + 1);
    });

    it('gives a sentence that failed ahead one normal try when it is needed', async () => {
        const { cache, speech } = failing();
        cache.want('one', ['two']);
        await settle();
        const before = speech.mock.calls.length;
        await expect(cache.need('two')).rejects.toMatchObject({ failure: 'failed' });
        expect(speech).toHaveBeenCalledTimes(before + 1);
        await settle();
        expect(speech).toHaveBeenCalledTimes(before + 1);
    });

    it('asks again once forgiven', async () => {
        const { cache, speech } = failing();
        cache.want('one', ['two']);
        await settle();
        const before = speech.mock.calls.length;
        cache.forgive();
        cache.want('one', ['two']);
        await settle();
        expect(speech.mock.calls.length).toBe(before + 2);
        expect(speech.mock.calls.length).toBeLessThan(before + 4);
    });

    it('tells of a failure that is no cancel, so a voice that is gone shows as gone', async () => {
        const { cache, failures } = failing('not_installed');
        cache.want('one', ['two']);
        await settle();
        expect(failures).toContain('not_installed');
    });

    it('does not count a cancelled request as a failure', async () => {
        const { api, calls } = service();
        const failures: string[] = [];
        const cache = createSpeechCache({ api, language: () => 'vi', voice: () => 'F1', make: open(), onFailure: (e) => failures.push(e.failure) });
        cache.want('one', ['two']);
        cache.want('other', []);
        await settle();
        expect(calls[1].signal.aborted).toBe(true);
        expect(failures).toEqual([]);
        // and a sentence that was cancelled is asked for when it is wanted again
        cache.want('one', ['two']);
        expect(calls.filter((c) => c.request.text === 'two').length).toBe(2);
    });
});
