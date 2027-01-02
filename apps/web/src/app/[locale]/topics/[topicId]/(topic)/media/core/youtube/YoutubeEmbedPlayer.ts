import MediaPlayerController from '../MediaPlayerController';

const YOUTUBE_ORIGIN = 'https://www.youtube.com';
const ASK_EVERY_MS = 250;

export const youtubeEmbedUrl = (videoId: string, pageOrigin: string): string =>
    `${YOUTUBE_ORIGIN}/embed/${encodeURIComponent(videoId)}?${new URLSearchParams({ enablejsapi: '1', origin: pageOrigin })}`;

/**
 * Controls a plain YouTube <iframe> by postMessage, the protocol YouTube's own IFrame script speaks. Loading
 * that script would run YouTube's code inside this page, which in the Desktop App holds the launch token.
 */
export class YoutubeEmbedPlayer implements MediaPlayerController {
    private currentTime = 0;
    private answered = false;
    private playing = false;

    constructor(private readonly frame: () => Window | null) {}

    seekTo(seconds: number): void {
        this.command('seekTo', [seconds, true]);
        this.play();
    }

    play(): void {
        this.command('playVideo', []);
    }

    pause(): void {
        this.command('pauseVideo', []);
    }

    seekToPaused(seconds: number): void {
        this.command('seekTo', [seconds, true]);
        this.pause();
        this.currentTime = seconds;
    }

    isPlaying(): boolean {
        return this.playing;
    }

    getCurrentTime(): number {
        return this.currentTime;
    }

    /**
     * The player sends no reports until the page says it is listening, and drops that message while it is still
     * loading, so ask until something comes back. Returns a function that stops asking.
     */
    listen(): () => void {
        this.answered = false;
        const timer = setInterval(() => {
            if (this.answered) {
                clearInterval(timer);
                return;
            }
            this.post({ event: 'listening', id: 'dozu', channel: 'widget' });
        }, ASK_EVERY_MS);
        return () => clearInterval(timer);
    }

    handleMessage({ data, origin, source }: Pick<MessageEvent, 'data' | 'origin' | 'source'>): void {
        if (origin !== YOUTUBE_ORIGIN || source !== this.frame() || typeof data !== 'string') return;

        let message: { info?: { currentTime?: unknown; playerState?: unknown } } | null;
        try {
            message = JSON.parse(data);
        } catch {
            return;
        }
        if (!message) return;

        this.answered = true;
        if (typeof message.info?.currentTime === 'number') this.currentTime = message.info.currentTime;
        // YouTube's player states: 1 is playing, 3 is buffering on the way to playing
        const state = message.info?.playerState;
        if (typeof state === 'number') this.playing = state === 1 || state === 3;
    }

    private command(func: string, args: unknown[]): void {
        this.post({ event: 'command', func, args });
    }

    private post(message: object): void {
        this.frame()?.postMessage(JSON.stringify(message), YOUTUBE_ORIGIN);
    }
}
