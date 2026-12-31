import type { Point, Rect } from './geometry';
import type { SceneLayout } from './layout';

/**
 * Where the learner's drawings go when the things move. A drawing is stored in board coordinates of the step layout, so
 * that it is where it was drawn whenever the steps are told. In the final picture the things stand elsewhere; each drawing
 * is shown moved along with the thing it is on (the nearest one), without the stored place changing. A drawing made or
 * moved in the final picture is put back the same way, so that in the step layout it is by the same thing.
 */
export interface Follow {
    /** How far to move a drawing with these stored bounds so that it is shown by the same thing in the final picture. */
    show(bounds: Rect): Point;
    /** How far to move a drawing with these bounds, as seen in the final picture, to store it by the same thing in the step layout. */
    keep(bounds: Rect): Point;
}

const NONE: Point = { x: 0, y: 0 };

/** The things a drawing can be on: everything with a place of its own (a search inside a box is part of the box). */
const things = (layout: SceneLayout): { id: string; rect: Rect }[] => {
    const hosted = new Set(layout.nodes.flatMap((n) => (n.kind === 'strip' && n.host ? [n.id] : [])));
    return layout.nodes.filter((n) => !hosted.has(n.id)).map((n) => ({ id: n.id, rect: n.rect }));
};

/** The distance from a point to a rectangle: nothing inside it. */
const gap = (p: Point, r: Rect): number => Math.hypot(Math.max(r.x - p.x, 0, p.x - (r.x + r.w)), Math.max(r.y - p.y, 0, p.y - (r.y + r.h)));

const nearest = (list: { id: string; rect: Rect }[], at: Point): string | undefined => {
    let best: string | undefined;
    let bestGap = Infinity;
    let bestMiddle = Infinity;
    for (const t of list) {
        const g = gap(at, t.rect);
        const middle = Math.hypot(at.x - (t.rect.x + t.rect.w / 2), at.y - (t.rect.y + t.rect.h / 2));
        if (g < bestGap - 0.001 || (Math.abs(g - bestGap) <= 0.001 && middle < bestMiddle)) {
            best = t.id;
            bestGap = g;
            bestMiddle = middle;
        }
    }
    return best;
};

const middleOf = (b: Rect): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

export const followThings = (steps: SceneLayout, whole: SceneLayout): Follow => {
    const was = things(steps);
    const now = things(whole);
    const wasById = new Map(was.map((t) => [t.id, t.rect]));
    const nowById = new Map(now.map((t) => [t.id, t.rect]));
    const move = (from: Map<string, Rect>, to: Map<string, Rect>, id: string | undefined): Point => {
        const a = id ? from.get(id) : undefined;
        const b = id ? to.get(id) : undefined;
        return a && b ? { x: b.x - a.x, y: b.y - a.y } : NONE;
    };
    return {
        show: (bounds) => move(wasById, nowById, nearest(was, middleOf(bounds))),
        keep: (bounds) => move(nowById, wasById, nearest(now, middleOf(bounds))),
    };
};
