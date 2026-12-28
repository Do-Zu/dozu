import type { BoardView, Point, Rect } from './types';

/** Sizes of the tutor's parts. Maps are wide with room for a note, steps are narrower and taller. */
export const MAP_PART = { w: 230, h: 88 } as const;
export const STEP_PART = { w: 168, h: 112 } as const;

const MAP_COL_TWO = 470;
const MAP_COL_THREE = 400;
const MAP_ROW = 176;
const STEP_COL = 218;
const STEP_ROW = 212;
const STEPS_PER_ROW = 4;

type Link = BoardView['links'][number];

const validLinks = (board: Pick<BoardView, 'parts' | 'links'>): Link[] => {
    const ids = new Set(board.parts.map((p) => p.id));
    return board.links.filter((l) => l.from !== l.to && ids.has(l.from) && ids.has(l.to));
};

/**
 * The order the parts are laid out in. A chain of steps follows its links from the part that nothing leads to; a map
 * walks from the first part to a neighbour, so that linked parts end up next to each other. Parts that no link
 * reaches come last, in the order they were given.
 */
export const partOrder = (board: Pick<BoardView, 'shape' | 'parts' | 'links'>): string[] => {
    const links = validLinks(board);
    const ids = board.parts.map((p) => p.id);
    const seen = new Set<string>();
    const order: string[] = [];
    const visit = (id: string) => {
        seen.add(id);
        order.push(id);
    };
    const next = (id: string): string | undefined => {
        const out = links.filter((l) => l.from === id).map((l) => l.to);
        const into = board.shape === 'map' ? links.filter((l) => l.to === id).map((l) => l.from) : [];
        return [...out, ...into].find((n) => !seen.has(n));
    };
    const hasIncoming = (id: string) => links.some((l) => l.to === id);
    const starts = board.shape === 'steps' ? ids.filter((id) => !hasIncoming(id)) : [];
    const queue = [...starts, ...ids];
    for (const start of queue) {
        if (seen.has(start)) continue;
        let cur: string | undefined = start;
        while (cur) {
            visit(cur);
            cur = next(cur);
        }
    }
    return order;
};

/** Grid slots (column, row, in half columns for the triangle) around a rectangle, clockwise from the top left. */
const mapSlots = (n: number): Point[] => {
    const two = (c: number, r: number): Point => ({ x: c * MAP_COL_TWO, y: r * MAP_ROW });
    const three = (c: number, r: number): Point => ({ x: c * MAP_COL_THREE, y: r * MAP_ROW });
    switch (n) {
        case 1:
            return [two(0, 0)];
        case 2:
            return [two(0, 0), two(1, 0)];
        case 3:
            return [two(0, 0), two(1, 0), { x: MAP_COL_TWO / 2, y: MAP_ROW }];
        case 4:
            return [two(0, 0), two(1, 0), two(1, 1), two(0, 1)];
        case 5:
            return [three(0, 0), three(1, 0), three(2, 0), three(2, 1), three(0, 1)];
        case 6:
            return [three(0, 0), three(1, 0), three(2, 0), three(2, 1), three(1, 1), three(0, 1)];
        case 7:
            return [three(0, 0), three(1, 0), three(2, 0), three(2, 1), three(2, 2), three(1, 2), three(0, 2)];
        default:
            // not expected (a board has 3 to 7 parts): rows of three
            return Array.from({ length: n }, (_, i) => three(i % 3, Math.floor(i / 3)));
    }
};

/** Where the app puts each part, before the learner moves any. The AI never gives positions. */
export const layoutBoard = (board: Pick<BoardView, 'shape' | 'parts' | 'links'>): Record<string, Rect> => {
    const order = partOrder(board);
    const boxes: Record<string, Rect> = {};
    if (board.shape === 'steps') {
        order.forEach((id, i) => {
            const row = Math.floor(i / STEPS_PER_ROW);
            const at = i % STEPS_PER_ROW;
            const col = row % 2 === 0 ? at : STEPS_PER_ROW - 1 - at;
            boxes[id] = { x: col * STEP_COL, y: row * STEP_ROW, ...STEP_PART };
        });
        return boxes;
    }
    const slots = mapSlots(order.length);
    order.forEach((id, i) => {
        boxes[id] = { ...slots[i], ...MAP_PART };
    });
    return boxes;
};

/** Parts in the order a person reads them: along each row from the left, rows from the top. */
export const readingOrder = (boxes: Record<string, Rect>): string[] => {
    const entries = Object.entries(boxes).sort((a, b) => a[1].y - b[1].y || a[1].x - b[1].x);
    const rows: [string, Rect][][] = [];
    for (const entry of entries) {
        const row = rows[rows.length - 1];
        if (row && entry[1].y - row[0][1].y < row[0][1].h / 2) row.push(entry);
        else rows.push([entry]);
    }
    return rows.flatMap((row) => row.sort((a, b) => a[1].x - b[1].x).map(([id]) => id));
};

const GAP = 3;
const HEAD = 9;

const tip = (x: number, y: number, angle: number): string => {
    const arm = (a: number): string => `${x - HEAD * Math.cos(a)} ${y - HEAD * Math.sin(a)}`;
    return `M ${arm(angle - 0.5)} L ${x} ${y} L ${arm(angle + 0.5)}`;
};

export interface EdgeGeometry {
    path: string;
    head: string;
    start: Point;
    end: Point;
    label: Point;
}

/**
 * The curve between two parts, from the sides that face each other. It depends only on where the two parts are now,
 * so a link follows a part that was moved.
 */
export const edgeGeometry = (a: Rect, b: Rect): EdgeGeometry => {
    const ax = a.x + a.w / 2;
    const ay = a.y + a.h / 2;
    const bx = b.x + b.w / 2;
    const by = b.y + b.h / 2;
    const gapX = Math.max(b.x - a.x - a.w, a.x - b.x - b.w);
    const gapY = Math.max(b.y - a.y - a.h, a.y - b.y - b.h);
    if (gapX >= gapY) {
        const r = bx > ax ? 1 : -1;
        const x1 = ax + (r * a.w) / 2;
        const x2 = bx - r * (b.w / 2 + GAP);
        const m = (x1 + x2) / 2;
        return {
            path: `M ${x1} ${ay} C ${m} ${ay} ${m} ${by} ${x2} ${by}`,
            head: tip(x2, by, r > 0 ? 0 : Math.PI),
            start: { x: x1, y: ay },
            end: { x: x2, y: by },
            label: { x: m, y: (ay + by) / 2 },
        };
    }
    const r = by > ay ? 1 : -1;
    const y1 = ay + (r * a.h) / 2;
    const y2 = by - r * (b.h / 2 + GAP);
    const m = (y1 + y2) / 2;
    return {
        path: `M ${ax} ${y1} C ${ax} ${m} ${bx} ${m} ${bx} ${y2}`,
        head: tip(bx, y2, r > 0 ? Math.PI / 2 : -Math.PI / 2),
        start: { x: ax, y: y1 },
        end: { x: bx, y: y2 },
        label: { x: (ax + bx) / 2, y: m },
    };
};

/** Where every part is now: its laid out place, or the place the learner moved it to. For the facts of F13. */
export const partRects = (base: Record<string, Rect>, moved: Record<string, Point>): { id: string; rect: Rect }[] =>
    Object.entries(base).map(([id, r]) => ({ id, rect: { ...r, ...(moved[id] ?? {}) } }));
