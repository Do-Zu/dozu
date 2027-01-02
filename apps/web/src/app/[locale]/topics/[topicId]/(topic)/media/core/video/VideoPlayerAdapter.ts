import { RefObject } from 'react';
import MediaPlayerController from '../MediaPlayerController';

export class VideoPlayerAdapter implements MediaPlayerController {
    private readonly playerRef: RefObject<HTMLVideoElement | null>;
    constructor(playerRef: RefObject<HTMLVideoElement | null>) {
        this.playerRef = playerRef;
    }

    seekTo(seconds: number): void {
        if (this.playerRef.current) {
            this.playerRef.current.currentTime = seconds;
            this.playerRef.current.play();
        }
    }

    play(): void {
        if (this.playerRef.current) {
            this.playerRef.current.play();
        }
    }

    pause(): void {
        this.playerRef.current?.pause();
    }

    seekToPaused(seconds: number): void {
        if (this.playerRef.current) {
            this.playerRef.current.pause();
            this.playerRef.current.currentTime = seconds;
        }
    }

    isPlaying(): boolean {
        return this.playerRef.current ? !this.playerRef.current.paused : false;
    }

    getCurrentTime(): number {
        return this.playerRef.current?.currentTime || 0;
    }
}
