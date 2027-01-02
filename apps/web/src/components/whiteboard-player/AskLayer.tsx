'use client';

import { Check, X } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { AskPart, AskView } from './askView';
import { markShift, markSide, partInView, MARK } from './askMarks';
import type { Rect } from './geometry';

/**
 * The marks on the picture while the sentence that helps is told and while the reason is: a part that was tapped wrongly, or that
 * answers, has an outline and a mark with a word on it, drawn over the scene in board coordinates so that they follow the camera.
 * The colour is never the only sign: the mark and the name are also what a screen reader says. The parts that wait for a tap are
 * tiles (`AskTiles.tsx`), not drawn here.
 */

export interface AskLayerLabels {
    marks: { miss: string; right: string; answer: string };
    /** The name a screen reader says for a part that is tapped or marked. */
    part: (part: AskPart) => string;
}

export interface AskLayerProps {
    view: AskView;
    /** Where each part is on the board (board coordinates). */
    rects: Record<string, Rect>;
    /** The camera's zoom: outlines and marks keep the size they have on the screen, whatever the zoom. */
    zoom: number;
    labels: AskLayerLabels;
    /** What a mark must not cover: the labels and the heads of the arrows that are drawn, in board coordinates. */
    avoid?: Rect[];
    /** The part of the board in view (board coordinates): a mark stays inside it. */
    visible?: Rect;
}

const TONE: Record<'miss' | 'right' | 'answer', string> = {
    miss: 'border-amber-600 bg-amber-500/10 dark:border-amber-400 dark:bg-amber-400/10',
    right: 'border-emerald-600 bg-emerald-600/10 dark:border-emerald-400 dark:bg-emerald-400/10',
    answer: 'border-blue-600 bg-blue-600/10 dark:border-blue-400 dark:bg-blue-400/15',
};

const MARK_TONE = {
    miss: 'bg-amber-600 text-white dark:bg-amber-400 dark:text-amber-950',
    right: 'bg-emerald-700 text-white dark:bg-emerald-400 dark:text-emerald-950',
    answer: 'bg-blue-700 text-white dark:bg-blue-400 dark:text-blue-950',
} as const;

const place = (rect: Rect, pad: number): CSSProperties => ({ position: 'absolute', left: rect.x - pad, top: rect.y - pad, width: rect.w + pad * 2, height: rect.h + pad * 2 });

export const AskLayer = ({ view, rects, zoom, labels, avoid = [], visible }: AskLayerProps) => {
    const scale = 1 / Math.max(zoom, 0.05);
    if (!view.active) return null;

    return (
        <div className="pointer-events-none absolute left-0 top-0 size-px overflow-visible" data-testid="ask-layer">
            {view.parts.map((part) => {
                const rect = rects[part.id];
                if (!rect || (part.status !== 'miss' && part.status !== 'right' && part.status !== 'answer')) return null;
                const pad = 5 * scale;
                const line = Math.max(2, 3 * scale);
                const box = { ...place(rect, pad), borderWidth: line, borderRadius: 16 * Math.max(1, scale * 0.6) } satisfies CSSProperties;
                // above the part, or below it when that would cover the label or the head of an arrow
                const width = part.mark && partInView(rect, visible) ? 48 + 9 * labels.marks[part.mark].length : 0;
                const below = !!part.mark && markSide(rect, avoid, zoom, width, visible) === 'below';
                const shift = part.mark ? markShift(rect, below ? 'below' : 'above', zoom, width, visible) : 0;
                // a part that is mostly out of view gets no mark (it would float over something else): its name is still there for a screen reader
                const mark = part.mark && partInView(rect, visible) ? (
                    <span
                        className={`pointer-events-none absolute left-1/2 ${below ? 'bottom-0' : 'top-0'} inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-[16px] font-semibold leading-5 shadow-md ${MARK_TONE[part.mark]}`}
                        data-side={below ? 'below' : 'above'}
                        style={{ height: MARK.height, transform: below ? `translate(calc(-50% + ${shift * scale}px), calc(100% + ${MARK.gap * scale}px)) scale(${scale})` : `translate(calc(-50% + ${shift * scale}px), calc(-100% - ${MARK.gap * scale}px)) scale(${scale})`, transformOrigin: below ? 'top center' : 'bottom center' }}
                        data-mark={part.mark}
                    >
                        {part.mark === 'miss' ? <X aria-hidden className="size-4" strokeWidth={3} /> : <Check aria-hidden className="size-4" strokeWidth={3} />}
                        {labels.marks[part.mark]}
                    </span>
                ) : null;
                return (
                    <div key={part.id} data-part={part.id} data-status={part.status} style={box} className={`pointer-events-none border-solid ${TONE[part.status]}`}>
                        <span className="sr-only">{labels.part(part)}</span>
                        {mark}
                    </div>
                );
            })}
        </div>
    );
};
