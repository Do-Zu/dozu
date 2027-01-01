'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useFollowEnd } from '../../hooks/useFollowEnd';

interface FollowAreaProps {
    /** The name a screen reader gives the area. */
    label: string;
    /** Changes when feedback arrives at the start of the area: it is scrolled into view. */
    feedback: string;
    /** The id of the question being answered: sending one brings the reader back to the end. */
    askingId: string | null;
    /** The area takes room only while it has something to show. */
    empty: boolean;
    children: ReactNode;
}

/**
 * Everything the learner reads after the board (what the check said, their questions and the answers) in one area that
 * scrolls on its own, so the board and the box stay on screen. A reader at its end follows new text; one who has scrolled up
 * is left where they are. It can be reached and scrolled with the keyboard.
 */
export default function FollowArea({ label, feedback, askingId, empty, children }: FollowAreaProps) {
    const regionRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const { follow, showStart } = useFollowEnd(regionRef, contentRef);

    const seen = useRef(feedback);
    useEffect(() => {
        if (seen.current === feedback) return;
        seen.current = feedback;
        showStart();
    }, [feedback, showStart]);

    useEffect(() => {
        if (askingId) follow();
    }, [askingId, follow]);

    return (
        <div
            ref={regionRef}
            role="region"
            aria-label={label}
            tabIndex={0}
            className={
                empty
                    ? 'hidden'
                    : 'relative min-h-[6rem] flex-[2_1_0] overflow-y-auto overscroll-contain rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
            }
        >
            <div ref={contentRef} className="flex flex-col gap-3">
                {children}
            </div>
        </div>
    );
}
