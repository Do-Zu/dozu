'use client';

import { ReactNode, useEffect, useState } from 'react';
import { Pause, Play, RotateCcw, Scaling, Minimize2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useTopicWorkspace } from '../../../context/TopicWorkspaceContext';

const SIZES = ['w-[340px]', 'w-[480px]', 'w-[280px]'];
const BACK_SECONDS = 10;

const buttonClass = 'flex h-11 items-center gap-1.5 rounded-lg bg-slate-800 px-3 text-sm hover:bg-slate-700';

/**
 * Holds the video. In Picture-in-Picture mode it floats in the corner. The same elements are drawn in both modes and only their
 * classes change: a player that is moved in the page is loaded again, and loses its place.
 */
export default function FloatingPlayer({ children }: { children: ReactNode }) {
    const t = useTranslations('topic.workspace.note');
    const { isPipMode, setIsPipMode, play, pause, isPlaying, seekTo, seekToPaused, getCurrentPosition } =
        useTopicWorkspace();
    const [size, setSize] = useState(0);
    const [playing, setPlaying] = useState(false);

    // the player is also started and stopped from its own controls, so ask it
    useEffect(() => {
        if (!isPipMode) return;
        const read = () => setPlaying(isPlaying());
        read();
        const timer = setInterval(read, 500);
        return () => clearInterval(timer);
    }, [isPipMode, isPlaying]);

    const back = () => {
        const to = Math.max(0, (getCurrentPosition() ?? 0) - BACK_SECONDS);
        if (playing) seekTo(to);
        else seekToPaused(to);
    };

    return (
        <div
            className={cn(
                isPipMode &&
                    'visible fixed bottom-6 right-6 z-50 max-w-[calc(100vw-3rem)] overflow-hidden rounded-2xl bg-slate-950 text-white shadow-2xl',
                isPipMode && SIZES[size],
            )}
        >
            <div className={cn(isPipMode && '[&>div]:!mb-0 [&_media-controller]:!aspect-video')}>{children}</div>
            {isPipMode && (
                <div className="flex items-center gap-1.5 p-1.5">
                    <button type="button" className={buttonClass} onClick={playing ? pause : play}>
                        {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
                        <span className="sr-only">{playing ? t('pause') : t('play')}</span>
                    </button>
                    <button type="button" className={buttonClass} onClick={back} aria-label={t('back')}>
                        <RotateCcw className="size-4" />
                        10s
                    </button>
                    <button
                        type="button"
                        className={buttonClass}
                        onClick={() => setSize((size + 1) % SIZES.length)}
                        aria-label={t('size')}
                    >
                        <Scaling className="size-4" />
                    </button>
                    <button type="button" className={cn(buttonClass, 'ml-auto')} onClick={() => setIsPipMode(false)}>
                        <Minimize2 className="size-4" />
                        {t('dock')}
                    </button>
                </div>
            )}
        </div>
    );
}
