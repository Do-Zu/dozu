import { overlaps, type Rect } from './geometry';
import type { SceneLayout } from './layout';
import type { SceneState } from './scene';

/**
 * Where the mark on a part goes ("Not this one", "Right", "Answer"): above the part, unless that would cover the label or the
 * head of an arrow, and then below it if that side is free. The mark keeps its size on the screen, so its size on the board follows
 * the zoom. Pure.
 */

/** The mark on the screen, in px: its height, the room between it and the outline, and the outline's own margin around the part. */
export const MARK = { height: 30, gap: 6, pad: 5 } as const;
/** The head of an arrow, as a box around its last point, in board units. */
const HEAD = 24;

export type MarkSide = 'above' | 'below';

/** The rectangle a mark takes on the board, above or below a part, for a mark `widthPx` wide on the screen. */
export const markRect = (part: Rect, side: MarkSide, zoom: number, widthPx: number): Rect => {
    const z = Math.max(zoom, 0.05);
    const w = widthPx / z;
    const h = MARK.height / z;
    const away = (MARK.pad + MARK.gap) / z;
    return { x: part.x + part.w / 2 - w / 2, y: side === 'above' ? part.y - away - h : part.y + part.h + away, w, h };
};

export const markSide = (part: Rect, avoid: Rect[], zoom: number, widthPx: number): MarkSide => {
    const free = (side: MarkSide) => !avoid.some((r) => overlaps(r, markRect(part, side, zoom, widthPx)));
    if (free('above')) return 'above';
    return free('below') ? 'below' : 'above';
};

/** What a mark must not cover: the label and the head of each arrow that is drawn. */
export const arrowObstacles = (layout: Pick<SceneLayout, 'edges'>, scene: Pick<SceneState, 'edges'>): Rect[] => {
    const out: Rect[] = [];
    for (const view of scene.edges) {
        const edge = layout.edges.find((e) => e.id === view.id);
        if (!edge) continue;
        if (edge.labelRect) out.push(edge.labelRect);
        const end = edge.path[edge.path.length - 1];
        if (end) out.push({ x: end.x - HEAD / 2, y: end.y - HEAD / 2, w: HEAD, h: HEAD });
    }
    return out;
};
