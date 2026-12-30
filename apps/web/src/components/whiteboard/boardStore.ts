import { createStore, type StoreApi } from 'zustand/vanilla';
import { moveItemTo } from './geometry';
import { ITEM_COLORS, type ItemColor, type LearnerItem, type LearnerItemDraft, type Point, type SavedBoard, type Tool } from './types';

/** F12: a board holds up to 200 learner items, and one text up to 500 characters. */
export const MAX_ITEMS = 200;
export const MAX_TEXT = 500;
/** F11: undo covers the last 50 changes. */
export const HISTORY_LIMIT = 50;
/** The points of one marker item: the Local Service refuses a whole save for more (boardPatch.ts, MAX_STROKE_POINTS). */
const MAX_POINTS = 5000;
/** Arrow-key steps on one thing, closer together than this, are one change. */
const JOIN_MS = 600;

interface Snapshot {
    items: LearnerItem[];
    moved: Record<string, Point>;
}

export interface BoardStoreState extends Snapshot {
    past: Snapshot[];
    future: Snapshot[];
    tool: Tool;
    color: ItemColor;
    selectedId: string | null;
    /** The board holds 200 items, so nothing more can be added. */
    full: boolean;

    addItem(draft: LearnerItemDraft): LearnerItem | null;
    updateItem(id: string, patch: Partial<LearnerItemDraft>): void;
    removeItem(id: string): void;
    /** Puts a part (by id) or an item at a new place: the top left corner of what it draws. */
    moveTo(id: string, to: Point, options?: { join?: string }): void;
    /** A gesture, such as a drag or a stroke of the eraser, is one change however many steps it has. */
    beginGesture(): void;
    endGesture(): void;
    undo(): boolean;
    redo(): boolean;
    canUndo(): boolean;
    canRedo(): boolean;
    select(id: string | null): void;
    setTool(tool: Tool): void;
    setColor(color: ItemColor): void;
    toSaved(): SavedBoard;
}

export type BoardStore = StoreApi<BoardStoreState>;

export const clampText = (text: string): string => {
    const chars = Array.from(text);
    return chars.length <= MAX_TEXT ? text : chars.slice(0, MAX_TEXT).join('');
};

/** A longer stroke is kept as several, each starting where the one before ends, so nothing drawn is lost. */
const splitLongStroke = (draft: LearnerItemDraft): LearnerItemDraft[] => {
    if (draft.kind !== 'marker' || draft.points.length <= MAX_POINTS) return [draft];
    const pieces: LearnerItemDraft[] = [];
    for (let from = 0; from < draft.points.length - 1; from += MAX_POINTS - 1) {
        pieces.push({ ...draft, points: draft.points.slice(from, from + MAX_POINTS) });
    }
    return pieces;
};

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const isColor = (c: unknown): c is ItemColor => ITEM_COLORS.includes(c as ItemColor);

const readItem = (raw: unknown): LearnerItem | null => {
    if (typeof raw !== 'object' || raw === null) return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.id !== 'string' || r.id === '' || !isColor(r.color)) return null;
    const base = { id: r.id, color: r.color };
    switch (r.kind) {
        case 'text':
            return finite(r.x) && finite(r.y) && typeof r.text === 'string' ? { ...base, kind: 'text', x: r.x, y: r.y, text: clampText(r.text) } : null;
        case 'rect':
        case 'ellipse':
            return finite(r.x) && finite(r.y) && finite(r.w) && finite(r.h) ? { ...base, kind: r.kind, x: r.x, y: r.y, w: r.w, h: r.h } : null;
        case 'arrow':
            return finite(r.x1) && finite(r.y1) && finite(r.x2) && finite(r.y2) ? { ...base, kind: 'arrow', x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2 } : null;
        case 'marker': {
            if (!Array.isArray(r.points) || r.points.length === 0 || r.points.length > MAX_POINTS) return null;
            const points: [number, number][] = [];
            for (const p of r.points) {
                if (!Array.isArray(p) || !finite(p[0]) || !finite(p[1])) return null;
                points.push([p[0], p[1]]);
            }
            return { ...base, kind: 'marker', points };
        }
        default:
            return null;
    }
};

/** Reads what a board saved. A shape it does not know is discarded, never guessed at. */
const readSaved = (raw: unknown): Snapshot => {
    const empty: Snapshot = { items: [], moved: {} };
    if (typeof raw !== 'object' || raw === null) return empty;
    const r = raw as Record<string, unknown>;
    if (r.format !== 1 || !Array.isArray(r.items)) return empty;
    const items: LearnerItem[] = [];
    const ids = new Set<string>();
    for (const entry of r.items) {
        if (items.length >= MAX_ITEMS) break;
        const item = readItem(entry);
        if (item && !ids.has(item.id)) {
            ids.add(item.id);
            items.push(item);
        }
    }
    const moved: Record<string, Point> = {};
    if (typeof r.moved === 'object' && r.moved !== null) {
        for (const [id, p] of Object.entries(r.moved as Record<string, unknown>)) {
            const pt = p as Record<string, unknown> | null;
            if (pt && finite(pt.x) && finite(pt.y)) moved[id] = { x: pt.x, y: pt.y };
        }
    }
    return { items, moved };
};

/** A selected part stays selected; a selected item that the step takes away does not. */
const keepSelection = (before: LearnerItem[], after: LearnerItem[], id: string | null): string | null =>
    id !== null && before.some((i) => i.id === id) && !after.some((i) => i.id === id) ? null : id;

const defaultId = (): string =>
    typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

interface Options {
    /** What `toSaved` wrote earlier. */
    saved?: unknown;
    now?: () => number;
    makeId?: () => string;
}

/**
 * The board's own state: the learner's items, the parts they moved, and the history of both. It lives outside the
 * React tree, so resizing the board or hiding the lesson cannot lose it (F14). Selection, tool and colour are not
 * history, and are not saved.
 */
export const createBoardStore = (options: Options = {}): BoardStore => {
    const now = options.now ?? Date.now;
    const makeId = options.makeId ?? defaultId;
    const start = readSaved(options.saved);
    let gesture: Snapshot | null = null;
    let lastJoin: { key: string; at: number } | null = null;

    return createStore<BoardStoreState>()((set, get) => {
        const snap = (): Snapshot => ({ items: get().items, moved: get().moved });

        /** Applies a change to the items or moved parts, keeping the history. */
        const change = (next: Snapshot, join?: string) => {
            const cur = get();
            if (next.items === cur.items && next.moved === cur.moved) return;
            let past = cur.past;
            const joined = join !== undefined && lastJoin !== null && lastJoin.key === join && now() - lastJoin.at < JOIN_MS;
            if (gesture === null && !joined) past = [...cur.past, snap()].slice(-HISTORY_LIMIT);
            lastJoin = gesture === null && join !== undefined ? { key: join, at: now() } : null;
            set({ ...next, past, future: gesture === null ? [] : cur.future, full: next.items.length >= MAX_ITEMS });
        };

        return {
            ...start,
            past: [],
            future: [],
            tool: 'select',
            color: 'ink',
            selectedId: null,
            full: start.items.length >= MAX_ITEMS,

            addItem: (draft) => {
                const cur = get();
                if (cur.items.length >= MAX_ITEMS) return null;
                const added = splitLongStroke(draft)
                    .slice(0, MAX_ITEMS - cur.items.length)
                    .map((piece) => ({ ...piece, id: makeId() }) as LearnerItem);
                for (const item of added) if (item.kind === 'text') item.text = clampText(item.text);
                const last = added[added.length - 1];
                change({ items: [...cur.items, ...added], moved: cur.moved });
                // after text, a rectangle, a circle or an arrow the learner is back to selecting; the marker keeps going
                set({ selectedId: last.id, tool: cur.tool === 'marker' ? 'marker' : 'select' });
                return last;
            },

            updateItem: (id, patch) => {
                const cur = get();
                if (!cur.items.some((i) => i.id === id)) return;
                const items = cur.items.map((i) => {
                    if (i.id !== id) return i;
                    const next = { ...i, ...patch, id, kind: i.kind } as LearnerItem;
                    if (next.kind === 'text') next.text = clampText(next.text);
                    return next;
                });
                change({ items, moved: cur.moved });
            },

            removeItem: (id) => {
                const cur = get();
                if (!cur.items.some((i) => i.id === id)) return;
                change({ items: cur.items.filter((i) => i.id !== id), moved: cur.moved });
                if (get().selectedId === id) set({ selectedId: null });
            },

            moveTo: (id, to, opts) => {
                const cur = get();
                const item = cur.items.find((i) => i.id === id);
                if (item) {
                    const moved = moveItemTo(item, to);
                    if (JSON.stringify(moved) === JSON.stringify(item)) return;
                    change({ items: cur.items.map((i) => (i.id === id ? moved : i)), moved: cur.moved }, opts?.join && `${opts.join}:${id}`);
                    return;
                }
                const at = cur.moved[id];
                if (at && at.x === to.x && at.y === to.y) return;
                change({ items: cur.items, moved: { ...cur.moved, [id]: { x: to.x, y: to.y } } }, opts?.join && `${opts.join}:${id}`);
            },

            beginGesture: () => {
                gesture = snap();
                lastJoin = null;
            },

            endGesture: () => {
                const before = gesture;
                gesture = null;
                if (!before) return;
                const cur = get();
                if (before.items === cur.items && before.moved === cur.moved) return;
                set({ past: [...cur.past, before].slice(-HISTORY_LIMIT), future: [] });
            },

            undo: () => {
                const cur = get();
                const prev = cur.past[cur.past.length - 1];
                if (!prev) return false;
                lastJoin = null;
                set({
                    ...prev,
                    past: cur.past.slice(0, -1),
                    future: [...cur.future, snap()],
                    full: prev.items.length >= MAX_ITEMS,
                    selectedId: keepSelection(cur.items, prev.items, cur.selectedId),
                });
                return true;
            },

            redo: () => {
                const cur = get();
                const next = cur.future[cur.future.length - 1];
                if (!next) return false;
                lastJoin = null;
                set({
                    ...next,
                    past: [...cur.past, snap()].slice(-HISTORY_LIMIT),
                    future: cur.future.slice(0, -1),
                    full: next.items.length >= MAX_ITEMS,
                    selectedId: keepSelection(cur.items, next.items, cur.selectedId),
                });
                return true;
            },

            canUndo: () => get().past.length > 0,
            canRedo: () => get().future.length > 0,
            select: (selectedId) => set({ selectedId }),
            setTool: (tool) => set({ tool, selectedId: tool === 'select' ? get().selectedId : null }),
            setColor: (color) => set({ color }),
            toSaved: () => ({ format: 1, items: get().items, moved: get().moved }),
        };
    });
};
