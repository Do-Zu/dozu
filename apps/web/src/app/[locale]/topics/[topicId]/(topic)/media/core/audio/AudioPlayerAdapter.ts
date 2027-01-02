import { RefObject } from 'react';
import MediaPlayerController from '../MediaPlayerController';
import H5AudioPlayer from 'react-h5-audio-player';

export class AudioPlayerAdapter implements MediaPlayerController {
    private readonly audioRef: RefObject<H5AudioPlayer | null>;
    constructor(audioRef: RefObject<H5AudioPlayer | null>) {
        this.audioRef = audioRef;
    }

    seekTo(seconds: number): void {
        const audio = this.audioRef.current?.audio.current;
        if (audio) {
            audio.currentTime = seconds;
            audio.play();
        }
    }

    play(): void {
        const audio = this.audioRef.current?.audio.current;
        if (audio) {
            audio.play();
        }
    }

    pause(): void {
        this.audioRef.current?.audio.current?.pause();
    }

    seekToPaused(seconds: number): void {
        const audio = this.audioRef.current?.audio.current;
        if (audio) {
            audio.pause();
            audio.currentTime = seconds;
        }
    }

    isPlaying(): boolean {
        const audio = this.audioRef.current?.audio.current;
        return audio ? !audio.paused : false;
    }

    getCurrentTime(): number {
        return this.audioRef.current?.audio.current?.currentTime || 0;
    }
}
