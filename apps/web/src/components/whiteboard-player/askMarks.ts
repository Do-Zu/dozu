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

/**
 * The side: above, unless that covers a label or the head of an arrow, or leaves the visible part of the board (`visible`, board
 * units); then below, if that is better. With no side that is both free and in view, the one that is in view, then the one that is free.
 */
export const markSide = (part: Rect, avoid: Rect[], zoom: number, widthPx: number, visible?: Rect): MarkSide => {
    const free = (side: MarkSide) => !avoid.some((r) => overlaps(r, markRect(part, side, zoom, widthPx)));
    const inView = (side: MarkSide) => {
        if (!visible) return true;
        const r = markRect(part, side, zoom, widthPx);
        return r.y >= visible.y && r.y + r.h <= visible.y + visible.h;
    };
    const sides: MarkSide[] = ['above', 'below'];
    return sides.find((s) => free(s) && inView(s)) ?? sides.find(inView) ?? sides.find(free) ?? 'above';
};

/** How far along the board a mark moves, in px on the screen, so that it does not leave the visible part of the board sideways. */
export const markShift = (part: Rect, side: MarkSide, zoom: number, widthPx: number, visible?: Rect): number => {
    if (!visible) return 0;
    const r = markRect(part, side, zoom, widthPx);
    const room = 4 / Math.max(zoom, 0.05);
    const left = visible.x + room - r.x;
    const right = visible.x + visible.w - room - (r.x + r.w);
    if (r.w > visible.w - 2 * room) return 0;
    return (left > 0 ? left : right < 0 ? right : 0) * zoom;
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

/** How much of a part must be in view for a mark on it to be clear about which part is meant. */
export const MARK_VIEW_SHARE = 0.6;

/**
 * Whether enough of the part is in the visible part of the board (both in board units) for its mark to be drawn. A mark on a part
 * that is mostly out of view would float over something else; a screen reader is told about the part in words all the same.
 */
export const partInView = (part: Rect, visible: Rect | undefined, share: number = MARK_VIEW_SHARE): boolean => {
    if (!visible) return true;
    const w = Math.min(part.x + part.w, visible.x + visible.w) - Math.max(part.x, visible.x);
    const h = Math.min(part.y + part.h, visible.y + visible.h) - Math.max(part.y, visible.y);
    if (w <= 0 || h <= 0) return false;
    const area = part.w * part.h;
    return area <= 0 ? true : (w * h) / area >= share;
};
