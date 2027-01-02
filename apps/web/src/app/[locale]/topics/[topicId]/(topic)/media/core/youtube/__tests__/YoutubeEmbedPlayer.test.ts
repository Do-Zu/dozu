import { describe, expect, it, vi } from 'vitest';
import { YoutubeEmbedPlayer, youtubeEmbedUrl } from '../YoutubeEmbedPlayer';

const YOUTUBE = 'https://www.youtube.com';

function make() {
    const sent: { message: Record<string, unknown>; origin: string }[] = [];
    const frame = {
        postMessage: (message: string, origin: string) => sent.push({ message: JSON.parse(message), origin }),
    } as unknown as Window;
    const player = new YoutubeEmbedPlayer(() => frame);
    const receive = (data: unknown, from: { origin?: string; source?: unknown } = {}) =>
        player.handleMessage({
            data: typeof data === 'string' ? data : JSON.stringify(data),
            origin: from.origin ?? YOUTUBE,
            source: (from.source ?? frame) as MessageEventSource,
        });
    return { player, sent, receive };
}

describe('the embedded YouTube player', () => {
    it('embeds with the message API switched on for this page', () => {
        const url = new URL(youtubeEmbedUrl('abcdefghijk', 'app://dozu'));

        expect(url.origin + url.pathname).toBe('https://www.youtube.com/embed/abcdefghijk');
        expect(url.searchParams.get('enablejsapi')).toBe('1');
        expect(url.searchParams.get('origin')).toBe('app://dozu');
    });

    it('seeks and plays by message, sent to YouTube only', () => {
        const { player, sent } = make();

        player.seekTo(93);

        expect(sent.map((s) => s.message)).toEqual([
            { event: 'command', func: 'seekTo', args: [93, true] },
            { event: 'command', func: 'playVideo', args: [] },
        ]);
        expect(sent.every((s) => s.origin === YOUTUBE)).toBe(true);
    });

    it('pauses by message', () => {
        const { player, sent } = make();

        player.pause();

        expect(sent.map((s) => s.message)).toEqual([{ event: 'command', func: 'pauseVideo', args: [] }]);
    });

    it('jumps to a time and stays paused: a jump alone starts playback, so it is paused again right after', () => {
        const { player, sent, receive } = make();

        player.seekToPaused(93);

        expect(sent.map((s) => s.message)).toEqual([
            { event: 'command', func: 'seekTo', args: [93, true] },
            { event: 'command', func: 'pauseVideo', args: [] },
        ]);
        // what the learner sees at once is the new time, before the player has reported it
        expect(player.getCurrentTime()).toBe(93);
        receive({ event: 'infoDelivery', info: { currentTime: 93.2 } });
        expect(player.getCurrentTime()).toBe(93.2);
    });

    it('knows the time the player reports', () => {
        const { player, receive } = make();
        expect(player.getCurrentTime()).toBe(0);

        receive({ event: 'infoDelivery', info: { currentTime: 12.5 } });
        receive({ event: 'infoDelivery', info: { volume: 40 } });

        expect(player.getCurrentTime()).toBe(12.5);
    });

    it('knows whether the video is playing', () => {
        const { player, receive } = make();
        expect(player.isPlaying()).toBe(false);

        receive({ event: 'infoDelivery', info: { playerState: 1 } });
        receive({ event: 'infoDelivery', info: { currentTime: 3 } });
        expect(player.isPlaying()).toBe(true);

        receive({ event: 'infoDelivery', info: { playerState: 2 } });
        expect(player.isPlaying()).toBe(false);
    });

    it('ignores messages from anywhere else, and ones it cannot read', () => {
        const { player, receive } = make();

        receive({ info: { currentTime: 1 } }, { origin: 'https://example.com' });
        receive({ info: { currentTime: 2 } }, { source: {} });
        receive('not json');
        receive('null');

        expect(player.getCurrentTime()).toBe(0);
    });

    it('asks for reports until the player answers', () => {
        vi.useFakeTimers();
        const { player, sent, receive } = make();

        const stop = player.listen();
        vi.advanceTimersByTime(600);
        expect(sent.length).toBeGreaterThan(1);
        expect(sent[0].message).toMatchObject({ event: 'listening' });

        receive({ event: 'initialDelivery', info: { currentTime: 0 } });
        const answered = sent.length;
        vi.advanceTimersByTime(2000);
        expect(sent.length).toBe(answered);

        stop();
        vi.useRealTimers();
    });

    it('keeps asking a player that takes long to load', () => {
        vi.useFakeTimers();
        const { player, sent } = make();

        const stop = player.listen();
        vi.advanceTimersByTime(60_000);
        const sofar = sent.length;
        vi.advanceTimersByTime(1000);

        expect(sent.length).toBeGreaterThan(sofar);
        stop();
        vi.useRealTimers();
    });

    it('stops asking when the player goes away', () => {
        vi.useFakeTimers();
        const { player, sent } = make();

        player.listen()();
        vi.advanceTimersByTime(2000);

        expect(sent.length).toBe(0);
        vi.useRealTimers();
    });
});
