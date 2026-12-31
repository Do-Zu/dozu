import { cameraFor, chooseFrame, visibleRect, visibleSize, type Camera, type Viewport } from './camera';
import { contains, union, type Rect } from './geometry';
import type { Phase } from './engine';
import type { SceneLayout } from './layout';
import { shownRect, type SceneState } from './scene';
import { ROW_WIDTH } from './layout';
import { MIN_ZOOM } from './text';

/** The least zoom is where the smallest text is 14 px; the most is a close look at one thing. */
export const ZOOM_RANGE = { min: MIN_ZOOM, max: 1.4 } as const;

export interface TutorView {
    layout: SceneLayout;
    scene: SceneState;
    phase: Phase;
    viewport: Viewport;
    /** With less movement the camera only cuts, and only when what is told is no longer in view. */
    reduced?: boolean;
    /** The camera as it is now (reduced motion keeps it while it still shows what is told). */
    previous?: Camera;
}

/** The whole picture is an overview: it may go below the readable zoom, as far as it must to show everything. */
const OVERVIEW = { min: 0.1, max: 1 } as const;
/** A thing too big to be read at the least zoom is shown whole, smaller, rather than cut. */
const LOWEST = 0.25;

/** Nothing is on the board yet: the first corner of where things will go, as much as is readable. */
const corner = (bounds: Rect, viewport: Viewport): Rect => {
    const room = visibleSize(viewport);
    return { x: bounds.x, y: bounds.y, w: Math.min(bounds.w, (room.w * 0.9) / ZOOM_RANGE.min), h: Math.min(bounds.h, (room.h * 0.9) / ZOOM_RANGE.min) };
};

/**
 * The rectangles the camera frames: what is told, or what the step that just ended put on the board when the tutor is
 * calm, as many as are readable together (the newest), or the whole board for the whole picture.
 */
export const framed = ({ layout, scene, phase }: Pick<TutorView, 'layout' | 'scene' | 'phase'>, viewport: Viewport): Rect[] => {
    if (phase === 'whole' || phase === 'ready') return [layout.bounds];
    const told = scene.focusRects.length > 0;
    const things = told ? scene.focusRects : scene.recent.length ? scene.recent : [shownRect(layout, scene) ?? corner(layout.bounds, viewport)];
    const arrows = told ? scene.focusArrows : scene.recentArrows;
    const frame = chooseFrame(things, viewport, ZOOM_RANGE);
    // an arrow is framed with the things when they still fit together readably; a long way round is not worth losing them for
    for (const arrow of arrows) if (chooseFrame([...frame, arrow], viewport, ZOOM_RANGE).length === frame.length + 1) frame.push(arrow);
    return frame;
};

export const lookAt = (view: Pick<TutorView, 'layout' | 'scene' | 'phase'>, viewport: Viewport): Rect => union(framed(view, viewport));

export const tutorCamera = (view: TutorView): Camera => {
    if (view.phase === 'whole' || view.phase === 'ready') return cameraFor(view.layout.bounds, view.viewport, OVERVIEW);
    const rect = lookAt(view, view.viewport);
    if (view.reduced && view.previous) {
        const seen = visibleRect(view.previous, view.viewport);
        if (contains(seen, rect)) return view.previous;
    }
    const room = visibleSize(view.viewport);
    const fits = rect.w * ZOOM_RANGE.min <= room.w && rect.h * ZOOM_RANGE.min <= room.h;
    return cameraFor(rect, view.viewport, fits ? ZOOM_RANGE : { min: LOWEST, max: ZOOM_RANGE.max });
};

/**
 * How wide a row of things may be on a board of this width (pixels), so that a row is readable at the least zoom: a narrow
 * board gets narrower rows (and more of them) instead of a wide board it can only show a corner of. Chosen when the session
 * is about to start, and kept, so that nothing moves while it is told.
 */
export const rowWidthFor = (boardWidth: number): number => {
    if (!(boardWidth > 0)) return ROW_WIDTH;
    return Math.round(Math.min(ROW_WIDTH, Math.max(520, (boardWidth / MIN_ZOOM) * 0.92)));
};
