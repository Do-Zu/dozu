import { distanceToRect, isClosedStroke, itemBounds, pointInEllipse, pointInPolygon, pointInRect, rectCenter } from './geometry';
import type { BoardFacts, LearnerItem, PartRect, Point, Rect, ThingRef } from './types';

/** An arrow or line that ends this close to a thing, in board pixels, links to it (F13). The zoom does not matter. */
export const LINK_DISTANCE = 24;

const isCircle = (item: LearnerItem): boolean => item.kind === 'rect' || item.kind === 'ellipse' || (item.kind === 'marker' && isClosedStroke(item.points));

const surrounds = (item: LearnerItem, p: Point): boolean => {
    switch (item.kind) {
        case 'rect':
            return pointInRect(p, itemBounds(item));
        case 'ellipse':
            return pointInEllipse(p, itemBounds(item));
        case 'marker':
            return isClosedStroke(item.points) && pointInPolygon(p, item.points);
        default:
            return false;
    }
};

/** Parts with a rectangle, a circle or a closed marker stroke around their centre. In the order of `parts`. */
export const getCircledPartIds = (items: readonly LearnerItem[], parts: readonly PartRect[]): string[] => {
    const shapes = items.filter(isCircle);
    return parts.filter((part) => shapes.some((s) => surrounds(s, rectCenter(part.rect)))).map((part) => part.id);
};

interface Thing {
    ref: ThingRef;
    rect: Rect;
}

const nearest = (things: readonly Thing[], p: Point): Thing | null => {
    let best: Thing | null = null;
    let bestD = LINK_DISTANCE;
    for (const t of things) {
        const d = distanceToRect(p, t.rect);
        if (d <= bestD && (best === null || d < bestD)) {
            best = t;
            bestD = d;
        }
    }
    return best;
};

/** The two ends of an arrow, or of a marker line that is not closed. */
const endsOf = (item: LearnerItem): [Point, Point] | null => {
    if (item.kind === 'arrow') return [{ x: item.x1, y: item.y1 }, { x: item.x2, y: item.y2 }];
    if (item.kind === 'marker' && item.points.length >= 2 && !isClosedStroke(item.points)) {
        const a = item.points[0];
        const b = item.points[item.points.length - 1];
        return [{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }];
    }
    return null;
};

const same = (a: ThingRef, b: ThingRef) => a.kind === b.kind && a.id === b.id;

/**
 * Pairs of things (parts, or the learner's typed notes) that a line or arrow joins: each end within 24 px of a
 * thing, and not the same thing at both ends. The arrow's direction is kept. A pair is listed once.
 */
export const getLinks = (lines: readonly LearnerItem[], parts: readonly PartRect[], notes: readonly LearnerItem[]): BoardFacts['links'] => {
    const things: Thing[] = [
        ...parts.map((p): Thing => ({ ref: { kind: 'part', id: p.id }, rect: p.rect })),
        ...notes.flatMap((n): Thing[] => (n.kind === 'text' ? [{ ref: { kind: 'note', id: n.id, text: n.text }, rect: itemBounds(n) }] : [])),
    ];
    const out: BoardFacts['links'] = [];
    for (const line of lines) {
        const ends = endsOf(line);
        if (!ends) continue;
        const from = nearest(things, ends[0]);
        const to = nearest(things, ends[1]);
        if (!from || !to || same(from.ref, to.ref)) continue;
        if (out.some((l) => same(l.from, from.ref) && same(l.to, to.ref))) continue;
        out.push({ from: from.ref, to: to.ref });
    }
    return out;
};

/** What the tutor is told about the learner's marks: which parts are circled and what is linked. */
export const getBoardFacts = (items: readonly LearnerItem[], parts: readonly PartRect[]): BoardFacts => ({
    circled: getCircledPartIds(items, parts),
    links: getLinks(items, parts, items),
});
