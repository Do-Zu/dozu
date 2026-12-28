import type { LearnerItem, Point, Rect } from './types';

export const rectCenter = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

export const pointInRect = (p: Point, r: Rect): boolean => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

/** The point is inside the ellipse that fits in the rectangle. */
export const pointInEllipse = (p: Point, r: Rect): boolean => {
    if (r.w <= 0 || r.h <= 0) return false;
    const dx = (p.x - (r.x + r.w / 2)) / (r.w / 2);
    const dy = (p.y - (r.y + r.h / 2)) / (r.h / 2);
    return dx * dx + dy * dy <= 1;
};

/** Ray casting. The last point joins the first. */
export const pointInPolygon = (p: Point, poly: readonly (readonly [number, number])[]): boolean => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i];
        const [xj, yj] = poly[j];
        if (yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
};

/** 0 when the point is inside the rectangle, else the distance to its edge. */
export const distanceToRect = (p: Point, r: Rect): number => {
    const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
    const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
    return Math.hypot(dx, dy);
};

export const distanceToSegment = (p: Point, a: readonly [number, number], b: readonly [number, number]): number => {
    const vx = b[0] - a[0];
    const vy = b[1] - a[1];
    const len2 = vx * vx + vy * vy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a[0]) * vx + (p.y - a[1]) * vy) / len2));
    return Math.hypot(p.x - (a[0] + t * vx), p.y - (a[1] + t * vy));
};

const distanceToPolyline = (p: Point, pts: readonly (readonly [number, number])[]): number => {
    if (pts.length === 1) return Math.hypot(p.x - pts[0][0], p.y - pts[0][1]);
    let best = Infinity;
    for (let i = 1; i < pts.length; i++) best = Math.min(best, distanceToSegment(p, pts[i - 1], pts[i]));
    return best;
};

export const pathLength = (pts: readonly (readonly [number, number])[]): number => {
    let sum = 0;
    for (let i = 1; i < pts.length; i++) sum += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return sum;
};

const boundsOf = (pts: readonly (readonly [number, number])[]): Rect => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of pts) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
};

/** A marker stroke that comes back to where it began, around something, counts as a circle (F13). */
export const isClosedStroke = (pts: readonly (readonly [number, number])[]): boolean => {
    if (pts.length < 8) return false;
    const b = boundsOf(pts);
    if (b.w < 24 || b.h < 24) return false;
    const gap = Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
    return gap <= 0.25 * Math.hypot(b.w, b.h);
};

/** Ramer-Douglas-Peucker, without recursion. Keeps the ends. */
export const simplifyStroke = (pts: [number, number][], epsilon: number): [number, number][] => {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length);
    keep[0] = 1;
    keep[pts.length - 1] = 1;
    const stack: [number, number][] = [[0, pts.length - 1]];
    while (stack.length) {
        const [lo, hi] = stack.pop()!;
        let far = -1;
        let farD = epsilon;
        for (let i = lo + 1; i < hi; i++) {
            const d = distanceToSegment({ x: pts[i][0], y: pts[i][1] }, pts[lo], pts[hi]);
            if (d > farD) {
                far = i;
                farD = d;
            }
        }
        if (far > -1) {
            keep[far] = 1;
            stack.push([lo, far], [far, hi]);
        }
    }
    return pts.filter((_, i) => keep[i] === 1);
};

/** Characters on one line of a text item, and the size of one character: matched to the CSS of the text node. */
const TEXT_CHARS_PER_LINE = 24;
const TEXT_CHAR_WIDTH = 8.5;
const TEXT_LINE_HEIGHT = 22;
const TEXT_MAX_WIDTH = 220;
const TEXT_PADDING = 16;

/** An estimate of how large a text item looks. The browser measures the real node; the pure code cannot. */
export const estimateTextSize = (text: string): { w: number; h: number } => {
    const lines = text.split('\n').map((l) => Array.from(l).length);
    const rows = lines.reduce((n, len) => n + Math.max(1, Math.ceil(len / TEXT_CHARS_PER_LINE)), 0);
    const widest = Math.max(4, ...lines.map((len) => Math.min(len, TEXT_CHARS_PER_LINE)));
    return { w: Math.min(TEXT_MAX_WIDTH, 20 + TEXT_CHAR_WIDTH * widest), h: TEXT_PADDING + TEXT_LINE_HEIGHT * Math.max(1, rows) };
};

export const itemBounds = (item: LearnerItem): Rect => {
    switch (item.kind) {
        case 'text': {
            const s = estimateTextSize(item.text);
            return { x: item.x, y: item.y, w: s.w, h: s.h };
        }
        case 'rect':
        case 'ellipse':
            return { x: item.x, y: item.y, w: item.w, h: item.h };
        case 'arrow':
            return boundsOf([[item.x1, item.y1], [item.x2, item.y2]]);
        case 'marker':
            return boundsOf(item.points);
    }
};

/** Moves an item so that the top left corner of its bounds is at the new place. */
export const moveItemTo = (item: LearnerItem, to: Point): LearnerItem => {
    const b = itemBounds(item);
    const dx = to.x - b.x;
    const dy = to.y - b.y;
    switch (item.kind) {
        case 'text':
        case 'rect':
        case 'ellipse':
            return { ...item, x: item.x + dx, y: item.y + dy };
        case 'arrow':
            return { ...item, x1: item.x1 + dx, y1: item.y1 + dy, x2: item.x2 + dx, y2: item.y2 + dy };
        case 'marker':
            return { ...item, points: item.points.map(([x, y]) => [x + dx, y + dy] as [number, number]) };
    }
};

const ellipseOutline = (r: Rect): [number, number][] =>
    Array.from({ length: 49 }, (_, k) => [
        r.x + r.w / 2 + (Math.cos((k * Math.PI) / 24) * r.w) / 2,
        r.y + r.h / 2 + (Math.sin((k * Math.PI) / 24) * r.h) / 2,
    ]);

/** How far a point is from what the item draws: the line for a shape or stroke, the box for a text. For the eraser. */
export const distanceToItem = (item: LearnerItem, p: Point): number => {
    switch (item.kind) {
        case 'text':
            return distanceToRect(p, itemBounds(item));
        case 'rect': {
            const r = itemBounds(item);
            return distanceToPolyline(p, [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h], [r.x, r.y]]);
        }
        case 'ellipse':
            return distanceToPolyline(p, ellipseOutline(itemBounds(item)));
        case 'arrow':
            return distanceToSegment(p, [item.x1, item.y1], [item.x2, item.y2]);
        case 'marker':
            return distanceToPolyline(p, item.points);
    }
};
