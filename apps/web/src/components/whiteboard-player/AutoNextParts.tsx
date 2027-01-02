'use client';

import { useEffect, useRef } from 'react';
import { AUTO_NEXT_MS } from './autoNext';

/**
 * What shows that a step goes on by itself, on and beside the controls that are there anyway: no box, no spinner.
 */

/**
 * A calm fill that runs across the Next button over the seconds of the countdown. It starts again (`run`) each time the countdown starts.
 * The browser runs it by the clock (a Web Animation), so it keeps time with the countdown even when the page is busy.
 */
export const NextFill = ({ run }: { run: number }) => {
    const fill = useRef<HTMLSpanElement>(null);
    useEffect(() => {
        const running = fill.current?.animate?.([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: AUTO_NEXT_MS, easing: 'linear', fill: 'forwards' });
        return () => running?.cancel();
    }, [run]);
    return <span ref={fill} aria-hidden data-testid="player-next-fill" className="pointer-events-none absolute inset-y-0 left-0 w-full origin-left bg-primary-foreground/25" style={{ transform: 'scaleX(0)' }} />;
};

/** For a learner who asked for less motion: the seconds left, in text beside the button, where the fill would run. Not announced: the start is. */
export const SecondsLeft = ({ text }: { text: string }) => (
    <span aria-hidden data-testid="player-next-left" className="text-sm tabular-nums leading-5 text-muted-foreground">
        {text}
    </span>
);

/** While the page sees whether a question is still to come for the step that ended: one quiet line, and nothing moves. */
export const HoldLine = ({ text }: { text: string }) => (
    <p data-testid="player-auto-hold" className="pointer-events-none max-w-full rounded-md bg-background/85 px-2 py-0.5 text-sm leading-5 text-muted-foreground">
        {text}
    </p>
);
