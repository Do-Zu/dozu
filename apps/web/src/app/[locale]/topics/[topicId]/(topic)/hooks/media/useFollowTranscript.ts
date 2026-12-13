import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { TranscriptFollower } from '../../media/core/transcript/TranscriptFollower';
import { ITranscriptSegment } from '../../types';

interface Options {
    panelRef: RefObject<HTMLElement>;
    transcript: ITranscriptSegment[];
    getCurrentTime: () => number | null;
    /** Whether the menu for selected text is open. */
    isMenuOpen: boolean;
}

export default function useFollowTranscript({ panelRef, transcript, getCurrentTime, isMenuOpen }: Options) {
    const [currentIndex, setCurrentIndex] = useState(-1);
    const [autoScroll, setAutoScroll] = useState(true);
    const followerRef = useRef<TranscriptFollower | null>(null);
    // the follower lives as long as the transcript does, so it reads these through a ref
    const latest = useRef({ getCurrentTime, isMenuOpen });
    latest.current = { getCurrentTime, isMenuOpen };

    useEffect(() => {
        const panel = panelRef.current;
        if (!panel) return;

        setCurrentIndex(-1);
        setAutoScroll(true);
        const follower = new TranscriptFollower({
            panel,
            page: window,
            startTimes: transcript.map((segment) => segment.startTime),
            getCurrentTime: () => latest.current.getCurrentTime(),
            isSelecting: () => latest.current.isMenuOpen || hasSelectionIn(panel),
            onCurrentChange: setCurrentIndex,
            onAutoScrollChange: setAutoScroll,
        });
        followerRef.current = follower;
        return follower.start();
    }, [panelRef, transcript]);

    const stopAutoScroll = useCallback(() => followerRef.current?.setAutoScroll(false), []);

    return {
        currentIndex,
        autoScroll,
        toggleAutoScroll: () => followerRef.current?.setAutoScroll(!autoScroll),
        stopAutoScroll,
    };
}

function hasSelectionIn(panel: HTMLElement): boolean {
    const selection = document.getSelection();
    return !!selection && !selection.isCollapsed && panel.contains(selection.anchorNode);
}
