export default interface MediaPlayerController {
    /** Jumps to a time and plays from there. */
    seekTo(seconds: number): void;
    play(): void;
    pause(): void;
    /** Jumps to a time and leaves the player paused: a jump alone may start playback. */
    seekToPaused(seconds: number): void;
    getCurrentTime(): number;
    isPlaying(): boolean;
}
