export interface Point {
    x: number;
    y: number;
}

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export const right = (r: Rect): number => r.x + r.w;
export const bottom = (r: Rect): number => r.y + r.h;
export const centre = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

export const inflate = (r: Rect, by: number): Rect => ({ x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by });

export const overlaps = (a: Rect, b: Rect): boolean => a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);

export const contains = (outer: Rect, inner: Rect): boolean => inner.x >= outer.x && inner.y >= outer.y && right(inner) <= right(outer) && bottom(inner) <= bottom(outer);

export const union = (rects: Rect[]): Rect => {
    if (rects.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
    const x = Math.min(...rects.map((r) => r.x));
    const y = Math.min(...rects.map((r) => r.y));
    return { x, y, w: Math.max(...rects.map(right)) - x, h: Math.max(...rects.map(bottom)) - y };
};

/** Whether the straight segment between two points passes through the inside of the rectangle (touching its edge does not count). */
export const segmentCrosses = (a: Point, b: Point, r: Rect): boolean => {
    // Liang-Barsky against the open rectangle
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    let t0 = 0;
    let t1 = 1;
    const clip = (p: number, q: number): boolean => {
        if (p === 0) return q > 0;
        const t = q / p;
        if (p < 0) {
            if (t >= t1) return false;
            if (t > t0) t0 = t;
        } else {
            if (t <= t0) return false;
            if (t < t1) t1 = t;
        }
        return true;
    };
    return clip(-dx, a.x - r.x) && clip(dx, right(r) - a.x) && clip(-dy, a.y - r.y) && clip(dy, bottom(r) - a.y) && t1 - t0 > 1e-9;
};

export const polylineLength = (points: Point[]): number => {
    let sum = 0;
    for (let i = 1; i < points.length; i++) sum += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    return sum;
};

/** The point at a fraction (0 to 1) of the way along a polyline. */
export const pointAt = (points: Point[], fraction: number): Point => {
    const total = polylineLength(points);
    if (points.length === 0) return { x: 0, y: 0 };
    if (total === 0) return points[0];
    let want = Math.min(1, Math.max(0, fraction)) * total;
    for (let i = 1; i < points.length; i++) {
        const len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
        if (want <= len || i === points.length - 1) {
            const f = len === 0 ? 0 : Math.min(1, want / len);
            return { x: points[i - 1].x + (points[i].x - points[i - 1].x) * f, y: points[i - 1].y + (points[i].y - points[i - 1].y) * f };
        }
        want -= len;
    }
    return points[points.length - 1];
};
