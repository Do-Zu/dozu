'use client';

import { Check, VolumeX } from 'lucide-react';
import { cn } from '@/lib/utils';

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:focus-visible:ring-blue-400';

/** The ring of the download: a track and the part that has arrived. */
const Ring = ({ percent }: { percent: number }) => {
    const round = 2 * Math.PI * 9;
    return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" strokeWidth="3" aria-hidden>
            <circle cx="12" cy="12" r="9" className="stroke-border-strong/60" />
            <circle cx="12" cy="12" r="9" className="stroke-blue-600 dark:stroke-blue-400" strokeLinecap="round" strokeDasharray={`${((round * percent) / 100).toFixed(1)} ${round.toFixed(1)}`} transform="rotate(-90 12 12)" />
        </svg>
    );
};

/**
 * Where the speaker button is when no voice reads the language: "Get a voice", and during the download the percent that has
 * arrived. Either opens the popup that fits.
 */
export const GetVoiceButton = ({ label, percent, downloading, onClick, iconOnly = false }: { label: string; percent: number; downloading: boolean; onClick: () => void; iconOnly?: boolean }) => (
    <button
        type="button"
        data-testid="player-get-voice"
        onClick={onClick}
        // icon only, with its name for a screen reader and a tooltip, where the words would push the buttons beside it to a second row
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
        className={cn('flex h-11 items-center gap-2 whitespace-nowrap rounded-full border border-input bg-background px-4 text-[15px] font-medium tabular-nums hover:bg-accent', iconOnly && 'min-w-11 justify-center px-3', FOCUS)}
    >
        {downloading ? <Ring percent={percent} /> : <VolumeX aria-hidden className="size-5" />}
        {!iconOnly && <span>{label}</span>}
    </button>
);

/** At the top left of the board: the voice came while its popup was closed. It takes no room, so nothing around it moves. */
export const ReadyNote = ({ text, action, onChoose }: { text: string; action: string; onChoose: () => void }) => (
    <div role="status" data-testid="player-voice-ready" className="absolute left-2 top-0.5 z-10 flex min-h-11 max-w-[calc(100%-1rem)] flex-wrap items-center gap-x-2 rounded-md bg-background/90 px-2 text-sm leading-5">
        <Check aria-hidden strokeWidth={2.5} className="size-5 shrink-0 text-green-700 dark:text-green-400" />
        <span className="text-body-foreground">{text}</span>
        <button type="button" onClick={onChoose} className={cn('h-11 whitespace-nowrap rounded-sm px-2 font-semibold text-blue-700 underline underline-offset-2 dark:text-blue-300', FOCUS)}>
            {action}
        </button>
    </div>
);

/** The quiet notes over the top of the board: no voice for the language, or the voice that gave up. */
export const BoardNote = ({ text, testId }: { text: string; testId: string }) => (
    // over the top margin of the board: it takes no room, so nothing around it moves and the panel gets no wider
    <p role="status" data-testid={testId} className="pointer-events-none absolute left-2 top-2 z-10 max-w-[calc(100%-1rem)] rounded-md bg-background/85 px-2 py-0.5 text-sm leading-5 text-muted-foreground">
        {text}
    </p>
);
