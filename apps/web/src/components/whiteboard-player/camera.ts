import { bottom, centre, right, union, type Point, type Rect } from './geometry';

export interface Camera {
    /** Where the top left corner of the board is on the screen, and the zoom, as React Flow keeps a viewport. */
    x: number;
    y: number;
    zoom: number;
}

export interface Viewport {
    w: number;
    h: number;
    /** Room taken at the edges by things that float over the board (the bars). */
    top: number;
    bottom: number;
    left: number;
    right: number;
}

export interface ZoomRange {
    min: number;
    max: number;
}

/** How much of the view the thing being told may fill: a little air around it. */
const AIR = 0.9;

export const visibleSize = (v: Viewport): { w: number; h: number } => ({ w: Math.max(1, v.w - v.left - v.right), h: Math.max(1, v.h - v.top - v.bottom) });

/** The zoom at which a rectangle just fits, within a range. */
export const zoomToFit = (rect: Rect, v: Viewport, range: ZoomRange): number => {
    const room = visibleSize(v);
    const fit = Math.min((room.w * AIR) / Math.max(1, rect.w), (room.h * AIR) / Math.max(1, rect.h));
    return Math.min(range.max, Math.max(range.min, fit));
};

/**
 * The camera that shows a rectangle in the middle of the free part of the view. When the rectangle is bigger than the view
 * at the least zoom allowed, its top left part is shown (the part the learner reads first), not its middle.
 */
export const cameraFor = (rect: Rect, v: Viewport, range: ZoomRange): Camera => {
    const zoom = zoomToFit(rect, v, range);
    const room = visibleSize(v);
    const c = centre(rect);
    const wide = rect.w * zoom > room.w;
    const high = rect.h * zoom > room.h;
    const x = wide ? v.left + (room.w * (1 - AIR)) / 2 - rect.x * zoom : v.left + room.w / 2 - c.x * zoom;
    const y = high ? v.top + (room.h * (1 - AIR)) / 2 - rect.y * zoom : v.top + room.h / 2 - c.y * zoom;
    return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, zoom: Math.round(zoom * 1000) / 1000 };
};

/** Where a rectangle of the board is on the screen under a camera. */
export const toScreen = (rect: Rect, camera: Camera): Rect => ({ x: rect.x * camera.zoom + camera.x, y: rect.y * camera.zoom + camera.y, w: rect.w * camera.zoom, h: rect.h * camera.zoom });

/** The part of the board a camera shows, in board units. */
export const visibleRect = (camera: Camera, v: Viewport): Rect => ({ x: (v.left - camera.x) / camera.zoom, y: (v.top - camera.y) / camera.zoom, w: visibleSize(v).w / camera.zoom, h: visibleSize(v).h / camera.zoom });

/**
 * What to show while something is told: the things in focus, in the order they were named, as many as fit at the least
 * zoom, keeping the newest. A thing dropped is still on the board, dimmed; the whole board is one tap away.
 */
export const chooseFrame = (focus: Rect[], v: Viewport, range: ZoomRange): Rect[] => {
    if (focus.length === 0) return [];
    const room = visibleSize(v);
    for (let from = 0; from < focus.length; from++) {
        const rect = union(focus.slice(from));
        if (rect.w * range.min <= room.w * AIR + 0.5 && rect.h * range.min <= room.h * AIR + 0.5) return focus.slice(from);
    }
    return [focus[focus.length - 1]];
};

export const chooseView = (focus: Rect[], v: Viewport, range: ZoomRange): Rect | undefined => {
    const frame = chooseFrame(focus, v, range);
    return frame.length ? union(frame) : undefined;
};

export const isInside = (p: Point, r: Rect): boolean => p.x >= r.x && p.x <= right(r) && p.y >= r.y && p.y <= bottom(r);
