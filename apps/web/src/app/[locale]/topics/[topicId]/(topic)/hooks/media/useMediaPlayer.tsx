import { useCallback, useRef } from 'react';
import MediaPlayerController from '../../media/core/MediaPlayerController';

/**
 * The functions keep their identity from one render to the next (they only read the ref): the whiteboard hands them to effects, and
 * an effect that runs again because a function changed would pause or move the video again.
 */
export default function useMediaPlayer() {
    const controllerRef = useRef<MediaPlayerController | null>(null);

    const registerPlayer = useCallback((controller: MediaPlayerController) => {
        controllerRef.current = controller;
    }, []);

    const seekTo = useCallback((seconds: number) => {
        controllerRef.current?.seekTo(seconds);
    }, []);

    const play = useCallback(() => {
        controllerRef.current?.play();
    }, []);

    const pause = useCallback(() => {
        controllerRef.current?.pause();
    }, []);

    const seekToPaused = useCallback((seconds: number) => {
        controllerRef.current?.seekToPaused(seconds);
    }, []);

    const isPlaying = useCallback(() => controllerRef.current?.isPlaying() ?? false, []);

    return { registerPlayer, seekTo, seekToPaused, play, pause, isPlaying, controllerRef };
}
