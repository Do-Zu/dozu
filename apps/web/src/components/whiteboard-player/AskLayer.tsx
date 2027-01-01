'use client';

import { Check, X } from 'lucide-react';
import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import type { AskPart, AskView } from './askView';
import type { Rect } from './geometry';

/**
 * The parts of the board that can be tapped when a step ends with a question, drawn over the scene in board coordinates so that
 * they follow the camera. A part that waits for a tap is a button with an outline; a part that was tapped wrongly, or that
 * answers, carries a mark with a word on it, so the colour is never the only sign. Everything a learner tells apart is a word:
 * the outline, the mark and the name are also what a screen reader says.
 */

export interface AskLayerLabels {
    /** The group of choices, with the question in it. */
    group: string;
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
    onTap: (id: string) => void;
    /** Changes when the first part is to take the keyboard focus (the question has just been told to the end, or the help has been told). */
    focusToken?: number;
    reduced: boolean;
}

const TONE: Record<Exclude<AskPart['status'], 'locked'>, string> = {
    open: 'border-blue-600 bg-blue-600/5 shadow-[0_0_0_4px_rgba(37,99,235,0.18)] dark:border-blue-400 dark:bg-blue-400/10 dark:shadow-[0_0_0_4px_rgba(96,165,250,0.22)]',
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

export const AskLayer = ({ view, rects, zoom, labels, onTap, focusToken, reduced }: AskLayerProps) => {
    const group = useRef<HTMLDivElement>(null);
    const scale = 1 / Math.max(zoom, 0.05);
    const token = useRef(focusToken);
    useEffect(() => {
        if (token.current === focusToken) return;
        token.current = focusToken;
        group.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    }, [focusToken, view.parts]);

    if (!view.active) return null;
    const buttons = () => Array.from(group.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        // the board takes Enter on a thing for itself and the arrows to move the view: on a part they belong to the part
        if (e.key === 'Enter') {
            e.stopPropagation();
            return;
        }
        const forward = e.key === 'ArrowRight' || e.key === 'ArrowDown';
        const back = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
        if (!forward && !back) return;
        const all = buttons();
        const at = all.indexOf(document.activeElement as HTMLButtonElement);
        if (at < 0) return;
        e.preventDefault();
        e.stopPropagation();
        all[(at + (forward ? 1 : all.length - 1)) % all.length].focus({ preventScroll: true });
    };

    return (
        <div ref={group} role="group" aria-label={labels.group} onKeyDown={onKeyDown} className="pointer-events-none absolute left-0 top-0 size-px overflow-visible" data-testid="ask-layer">
            {view.parts.map((part) => {
                const rect = rects[part.id];
                if (!rect || part.status === 'locked') return null;
                const pad = 5 * scale;
                const line = Math.max(2, 3 * scale);
                const tone = TONE[part.status];
                const box = { ...place(rect, pad), borderWidth: line, borderRadius: 16 * Math.max(1, scale * 0.6) } satisfies CSSProperties;
                const mark = part.mark ? (
                    <span
                        className={`pointer-events-none absolute left-1/2 top-0 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-[16px] font-semibold leading-5 shadow-md ${MARK_TONE[part.mark]}`}
                        style={{ transform: `translate(-50%, calc(-100% - 6px)) scale(${scale})`, transformOrigin: 'bottom center' }}
                        data-mark={part.mark}
                    >
                        {part.mark === 'miss' ? <X aria-hidden className="size-4" strokeWidth={3} /> : <Check aria-hidden className="size-4" strokeWidth={3} />}
                        {labels.marks[part.mark]}
                    </span>
                ) : null;
                if (part.status === 'open') {
                    return (
                        <button
                            key={part.id}
                            type="button"
                            data-part={part.id}
                            data-status="open"
                            aria-label={labels.part(part)}
                            onClick={() => onTap(part.id)}
                            style={box}
                            className={`nodrag nopan pointer-events-auto cursor-pointer border-solid outline-none transition-colors hover:bg-blue-600/15 focus-visible:ring-4 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:hover:bg-blue-400/20 dark:focus-visible:ring-blue-400 ${reduced ? '' : 'motion-safe:transition-shadow'} ${tone}`}
                        />
                    );
                }
                return (
                    <div key={part.id} data-part={part.id} data-status={part.status} style={box} className={`pointer-events-none border-solid ${tone}`}>
                        <span className="sr-only">{labels.part(part)}</span>
                        {mark}
                    </div>
                );
            })}
        </div>
    );
};
