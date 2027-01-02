'use client';

import { X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import type { AskPart, AskView } from './askView';
import { askGrid, GRID } from './askGrid';
import type { Rect } from './geometry';

/**
 * The parts of the board as large tiles while a question waits, in screen pixels over the board: the camera's zoom cannot make a
 * name small. The tiles are one group named with the question, a real button each, with the arrow keys moving between them. A
 * tile grows with its name and shows all of it. They glide from where their part stands on the screen; with reduced motion they
 * are just there (docs/whiteboard-step-questions.md, "Larger parts while a question waits").
 */

export interface AskTilesLabels {
    /** The group of choices, with the question in it. */
    group: string;
    /** What a screen reader says for a tile: the name, and that it was tried already when it was. */
    part: (part: AskPart) => string;
}

export interface AskTilesProps {
    view: AskView;
    /** The size of the board in px. */
    width: number;
    height: number;
    /** Where each part stands on the screen now, relative to the board: the tiles glide from there. A part that is not in view just appears. */
    from: Record<string, Rect | undefined>;
    labels: AskTilesLabels;
    onTap: (id: string) => void;
    /** Changes when the first part that can be tapped is to take the keyboard focus. */
    focusToken?: number;
    reduced: boolean;
}

const TONE = {
    open: 'border-blue-600 bg-blue-600/5 text-foreground shadow-[0_0_0_4px_rgba(37,99,235,0.18)] hover:bg-blue-600/15 dark:border-blue-400 dark:bg-blue-400/10 dark:shadow-[0_0_0_4px_rgba(96,165,250,0.22)] dark:hover:bg-blue-400/20',
    tried: 'border-amber-600 bg-amber-500/10 text-foreground dark:border-amber-400 dark:bg-amber-400/10',
    locked: 'border-border bg-card text-muted-foreground',
} as const;

const GLIDE_MS = 500;

export const AskTiles = ({ view, width, height, from, labels, onTap, focusToken, reduced }: AskTilesProps) => {
    const group = useRef<HTMLDivElement>(null);
    const token = useRef(focusToken);
    const buttons = () => Array.from(group.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);

    // the rows share the height of the board, each as high as its name needs at least. When the names need more than that the grid is as
    // high as they need and the board scrolls, so that nothing is squeezed; but first the padding above and below goes from 12 to 6 px,
    // since 12 px may be all that stands between the rows and a scroll
    useLayoutEffect(() => {
        const el = group.current;
        const box = el?.parentElement;
        if (!el || !box) return;
        const available = box.clientHeight;
        el.style.paddingTop = el.style.paddingBottom = `${GRID.pad}px`;
        el.style.height = `${Math.round(askGrid({ width, height, count: view.parts.length }).gridHeight)}px`;
        // offsets, not rectangles: a tile that is gliding has a transform, and the layout is what counts here
        const bottom = Math.max(...buttons().map((b) => b.offsetTop + b.offsetHeight), el.offsetTop) - el.offsetTop;
        const need = Math.ceil(bottom + GRID.pad);
        if (need <= el.offsetHeight + 0.5) return;
        const tight = need - (GRID.pad - GRID.padTight) * 2;
        if (tight <= available + 0.5) {
            el.style.paddingTop = el.style.paddingBottom = `${GRID.padTight}px`;
            el.style.height = `${Math.max(tight, Math.round(available))}px`;
        } else el.style.height = `${need}px`;
    });

    // the tiles glide from where their parts stand: measured once they are in place, before they are painted
    useLayoutEffect(() => {
        if (reduced) return;
        const root = group.current?.parentElement?.getBoundingClientRect();
        if (!root) return;
        for (const el of buttons()) {
            if (typeof el.animate !== 'function') return;
            const start = from[el.dataset.part ?? ''];
            const end = el.getBoundingClientRect();
            const seen = start && start.x < width && start.y < height && start.x + start.w > 0 && start.y + start.h > 0;
            if (!seen || !start) {
                el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: GLIDE_MS / 2, easing: 'ease', fill: 'backwards' });
                continue;
            }
            const scale = Math.min(1.5, Math.max(0.3, start.w / end.width));
            const dx = root.left + start.x + start.w / 2 - (end.left + end.width / 2);
            const dy = root.top + start.y + start.h / 2 - (end.top + end.height / 2);
            el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.6 }, { transform: 'none', opacity: 1 }], { duration: GLIDE_MS, easing: 'ease', fill: 'backwards' });
        }
        // they glide once, when they come up
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (token.current === focusToken) return;
        token.current = focusToken;
        group.current?.querySelector<HTMLButtonElement>('button:not([aria-disabled="true"])')?.focus({ preventScroll: true });
    }, [focusToken]);

    if (!view.active || !view.turn || view.parts.length === 0) return null;
    const grid = askGrid({ width, height, count: view.parts.length });

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        // the board takes Enter on a thing for itself and the arrows to move the view: on a tile they belong to the tile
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

    const layout: CSSProperties = {
        padding: GRID.pad,
        gap: GRID.gap,
        gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
        // the rows share the height: each is as high as its name needs (at least `minHeight`), and the rest is divided, up to `maxHeight` a row
        gridTemplateRows: `repeat(${grid.rows}, minmax(auto, 1fr))`,
        // a definite height, so that the rows really share it (with none, every row takes the height of the highest); see the effect
        height: Math.round(grid.gridHeight),
    };

    return (
        // over the whole board: nothing under it can be reached; when the rows do not fit the height they scroll here
        <div className="absolute inset-px z-20 flex flex-col overflow-y-auto overscroll-contain rounded-[inherit]" data-testid="ask-tiles">
            <div ref={group} role="group" aria-label={labels.group} onKeyDown={onKeyDown} className="my-auto grid shrink-0" style={layout}>
                {view.parts.map((part) => {
                    const disabled = part.status === 'tried';
                    return (
                        <button
                            key={part.id}
                            type="button"
                            data-part={part.id}
                            data-status={part.status}
                            aria-label={labels.part(part)}
                            aria-disabled={disabled || undefined}
                            onClick={() => {
                                if (!disabled && part.status === 'open') onTap(part.id);
                            }}
                            style={{ fontSize: grid.fontSize }}
                            className={`flex items-center justify-center gap-1.5 break-words rounded-[14px] border-2 px-2 py-1 text-center font-semibold leading-tight outline-none [overflow-wrap:anywhere] focus-visible:ring-4 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-blue-400 ${disabled ? 'cursor-default' : part.status === 'open' ? 'cursor-pointer' : 'cursor-default'} ${reduced ? '' : 'motion-safe:transition-colors'} ${TONE[part.status === 'open' || part.status === 'tried' ? part.status : 'locked']}`}
                        >
                            {disabled && <X aria-hidden className="size-4 shrink-0 text-amber-700 dark:text-amber-300" strokeWidth={3} />}
                            {/* keeps a tile at least `GRID.minHeight` high without a min-height, which would stop the row from growing with a long name */}
                            <span aria-hidden className="-mr-1.5 w-0 shrink-0 self-stretch" style={{ minHeight: GRID.minHeight - 12 }} />
                            <span>{part.name}</span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
};
