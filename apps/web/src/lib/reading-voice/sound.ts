import type { Clip, Sound, SpeechReply } from './reading.types';
import { wavSeconds } from './wav';

/** A sound played by an `<audio>` element. The page's CSP lets it play from a `blob:` address, the only one used. */
class AudioSound implements Sound {
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;

    constructor(private readonly audio: HTMLAudioElement) {
        audio.onended = () => this.onended?.();
        audio.onerror = () => this.onerror?.();
    }

    get currentTime(): number {
        return this.audio.currentTime;
    }
    set currentTime(seconds: number) {
        this.audio.currentTime = seconds;
    }
    get playbackRate(): number {
        return this.audio.playbackRate;
    }
    set playbackRate(rate: number) {
        // faster and slower speech keeps its pitch
        this.audio.preservesPitch = true;
        this.audio.playbackRate = rate;
    }
    play(): Promise<void> {
        return this.audio.play();
    }
    pause(): void {
        this.audio.pause();
    }
    release(): void {
        this.audio.onended = this.audio.onerror = null;
        this.audio.pause();
        this.audio.removeAttribute('src');
        this.audio.load();
    }
}

/** A clip of what the Local Service sent. Nothing is decoded until a sound is opened, and nothing is written anywhere. */
export function browserClip(reply: SpeechReply): Clip {
    const seconds = wavSeconds(reply.wav) ?? 0;
    let url: string | undefined;
    const open = new Set<Sound>();
    return {
        seconds,
        weights: reply.weights,
        open() {
            url ??= URL.createObjectURL(new Blob([reply.wav], { type: 'audio/wav' }));
            const sound = new AudioSound(new Audio(url));
            open.add(sound);
            const release = sound.release.bind(sound);
            sound.release = () => {
                open.delete(sound);
                release();
            };
            return sound;
        },
        release() {
            Array.from(open).forEach((sound) => sound.release());
            if (url) URL.revokeObjectURL(url);
            url = undefined;
        },
    };
}
