import { cameraFor, chooseView, visibleRect, type Camera, type Viewport } from './camera';
import { contains, type Rect } from './geometry';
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

/** What the tutor's camera looks at: what is told, or what is on the board when the tutor is calm, or all of it for the whole picture. */
export const lookAt = ({ layout, scene, phase }: Pick<TutorView, 'layout' | 'scene' | 'phase'>, viewport: Viewport): Rect => {
    if (phase === 'whole' || phase === 'ready') return layout.bounds;
    if (scene.focusRects.length) return chooseView(scene.focusRects, viewport, ZOOM_RANGE) ?? layout.bounds;
    // calm, at the end of a step: the things that came last, as many as are readable together
    const latest = layout.nodes.filter((n) => scene.nodes[n.id] && !scene.nodes[n.id].faded).map((n) => n.rect);
    return (latest.length ? chooseView(latest, viewport, ZOOM_RANGE) : undefined) ?? shownRect(layout, scene) ?? layout.bounds;
};

export const tutorCamera = (view: TutorView): Camera => {
    const rect = lookAt(view, view.viewport);
    if (view.reduced && view.previous && view.phase !== 'whole') {
        const seen = visibleRect(view.previous, view.viewport);
        if (contains(seen, rect)) return view.previous;
    }
    return cameraFor(rect, view.viewport, ZOOM_RANGE);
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
