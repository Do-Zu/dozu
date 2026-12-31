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

/** What a drawing can be on: a thing, and inside it the chips of a search and the sides of a comparison. */
interface Place {
    id: string;
    rect: Rect;
    /** The chips or sides inside it. */
    inner: { id: string; rect: Rect }[];
}

const places = (layout: SceneLayout): Place[] => {
    const hosted = new Map(layout.nodes.flatMap((n) => (n.kind === 'strip' && n.host ? [[n.id, n.host] as const] : [])));
    const list = layout.nodes.filter((n) => !hosted.has(n.id)).map((n) => ({ id: n.id, rect: n.rect, inner: [] as Place['inner'] }));
    const byId = new Map(list.map((p) => [p.id, p]));
    for (const t of Object.values(layout.targets)) {
        if (t.id === t.node) continue;
        const owner = byId.get(hosted.get(t.node) ?? t.node);
        owner?.inner.push({ id: t.id, rect: t.rect });
    }
    return list;
};

/** The distance from a point to a rectangle: nothing inside it. */
const gap = (p: Point, r: Rect): number => Math.hypot(Math.max(r.x - p.x, 0, p.x - (r.x + r.w)), Math.max(r.y - p.y, 0, p.y - (r.y + r.h)));

const middleOf = (b: Rect): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

const area = (r: Rect) => Math.max(r.w, 0) * Math.max(r.h, 0);
const common = (a: Rect, b: Rect): number => area({ x: Math.max(a.x, b.x), y: Math.max(a.y, b.y), w: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) });

const nearestPlace = (list: Place[], at: Point): Place | undefined => {
    let best: Place | undefined;
    let bestGap = Infinity;
    let bestMiddle = Infinity;
    for (const t of list) {
        const g = gap(at, t.rect);
        const m = Math.hypot(at.x - (t.rect.x + t.rect.w / 2), at.y - (t.rect.y + t.rect.h / 2));
        if (g < bestGap - 0.001 || (Math.abs(g - bestGap) <= 0.001 && m < bestMiddle)) {
            best = t;
            bestGap = g;
            bestMiddle = m;
        }
    }
    return best;
};

/**
 * What a drawing is on, in this layout: the chip or the side it is around or in, when it is on just one; otherwise the thing,
 * which is the one nearest its middle. A drawing that covers several chips, or the whole box, is on the box.
 */
const anchorIn = (list: Place[], bounds: Rect): string | undefined => {
    const place = nearestPlace(list, middleOf(bounds));
    if (!place) return undefined;
    const covered = place.inner.filter((c) => common(bounds, c.rect) >= area(c.rect) / 2);
    if (covered.length > 1) return place.id;
    if (covered.length === 1) return covered[0].id;
    const within = place.inner.filter((c) => gap(middleOf(bounds), c.rect) === 0);
    return within.length === 1 ? within[0].id : place.id;
};

const rectsOf = (list: Place[]): Map<string, Rect> => new Map(list.flatMap((p) => [[p.id, p.rect] as const, ...p.inner.map((c) => [c.id, c.rect] as const)]));

export const followThings = (steps: SceneLayout, whole: SceneLayout): Follow => {
    const was = places(steps);
    const now = places(whole);
    const wasRects = rectsOf(was);
    const nowRects = rectsOf(now);
    /** How far the middle of an anchor is from its middle in the other layout. */
    const move = (from: Map<string, Rect>, to: Map<string, Rect>, id: string | undefined): Point => {
        const a = id ? from.get(id) : undefined;
        const b = id ? to.get(id) : undefined;
        if (!a || !b) return NONE;
        const [p, q] = [middleOf(a), middleOf(b)];
        return { x: q.x - p.x, y: q.y - p.y };
    };
    const shift = (b: Rect, d: Point): Rect => ({ ...b, x: b.x + d.x, y: b.y + d.y });
    return {
        show: (bounds) => move(wasRects, nowRects, anchorIn(was, bounds)),
        keep: (bounds) => {
            // stored by the anchor it is on here, if the steps' layout would find it on the same one, so that showing it again puts it back exactly
            const first = anchorIn(now, bounds);
            const others = Array.from(nowRects.keys()).filter((id) => id !== first).sort((p, q) => gap(middleOf(bounds), nowRects.get(p)!) - gap(middleOf(bounds), nowRects.get(q)!));
            for (const id of first ? [first, ...others] : others) {
                const d = move(nowRects, wasRects, id);
                if (anchorIn(was, shift(bounds, d)) === id) return d;
            }
            return move(nowRects, wasRects, first);
        },
    };
};
