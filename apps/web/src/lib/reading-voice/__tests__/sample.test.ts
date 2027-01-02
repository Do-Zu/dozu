import { describe, expect, it, vi } from 'vitest';
import type { Clip, Sound, SpeechReply } from '../reading.types';
import { createSamplePlayer, SAMPLE_TEXT } from '../sample';

const setup = () => {
    const sounds: (Sound & { played: boolean; released: boolean })[] = [];
    const make = (reply: SpeechReply): Clip => ({
        seconds: 2,
        weights: reply.weights,
        open: () => {
            const sound = { currentTime: 0, playbackRate: 1, onended: null, onerror: null, played: false, released: false, play: async () => void (sound.played = true), pause: () => undefined, release: () => void (sound.released = true) } as Sound & { played: boolean; released: boolean };
            sounds.push(sound);
            return sound;
        },
        release: () => undefined,
    });
    const speech = vi.fn(async (): Promise<SpeechReply> => ({ wav: new ArrayBuffer(10), weights: [] }));
    const player = createSamplePlayer({ api: { speech }, make });
    return { player, speech, sounds };
};

describe('listening to a voice', () => {
    it('plays the sample sentence of the language in that voice, and is done when it ends', async () => {
        const { player, speech, sounds } = setup();
        await player.listen('M1', 'vi');
        expect(speech).toHaveBeenCalledWith({ text: SAMPLE_TEXT.vi, language: 'vi', voice: 'M1', priority: 'now' }, expect.any(AbortSignal));
        expect(sounds[0].played).toBe(true);
        expect(player.getState().voice).toBe('M1');
        sounds[0].onended?.();
        expect(player.getState().voice).toBeNull();
        expect(sounds[0].released).toBe(true);
    });

    it('stops when pressed again, and the sample is kept for the next time', async () => {
        const { player, speech, sounds } = setup();
        await player.listen('F1', 'en');
        await player.listen('F1', 'en');
        expect(player.getState().voice).toBeNull();
        expect(sounds[0].released).toBe(true);
        await player.listen('F1', 'en');
        expect(speech).toHaveBeenCalledTimes(1);
        expect(sounds).toHaveLength(2);
    });

    it('plays one voice at a time', async () => {
        const { player, sounds } = setup();
        await player.listen('F1', 'en');
        await player.listen('F2', 'en');
        expect(sounds[0].released).toBe(true);
        expect(sounds.filter((s) => !s.released)).toHaveLength(1);
        expect(player.getState().voice).toBe('F2');
    });

    it('does not play a sample that arrives after another press or after it was stopped', async () => {
        const { player, speech, sounds } = setup();
        let arrive: (r: SpeechReply) => void = () => undefined;
        speech.mockImplementationOnce(() => new Promise<SpeechReply>((r) => (arrive = r)));
        const first = player.listen('F1', 'en');
        expect(player.getState().voice).toBe('F1');
        player.stop();
        arrive({ wav: new ArrayBuffer(10), weights: [] as number[] });
        await first;
        expect(sounds).toHaveLength(0);
        expect(player.getState().voice).toBeNull();
    });

    it('says when it could not be made', async () => {
        const { player, speech } = setup();
        speech.mockRejectedValueOnce(new Error('down'));
        await player.listen('F1', 'en');
        expect(player.getState()).toEqual({ voice: null, failed: true });
        await player.listen('F1', 'en');
        expect(player.getState().failed).toBe(false);
    });
});
