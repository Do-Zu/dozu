import { cameraFor, chooseView, visibleRect, type Camera, type Viewport } from './camera';
import { contains, type Rect } from './geometry';
import type { Phase } from './engine';
import type { SceneLayout } from './layout';
import { shownRect, type SceneState } from './scene';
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
    const told = scene.focusRects.length ? chooseView(scene.focusRects, viewport, ZOOM_RANGE) : undefined;
    return told ?? shownRect(layout, scene) ?? layout.bounds;
};

export const tutorCamera = (view: TutorView): Camera => {
    const rect = lookAt(view, view.viewport);
    if (view.reduced && view.previous && view.phase !== 'whole') {
        const seen = visibleRect(view.previous, view.viewport);
        if (contains(seen, rect)) return view.previous;
    }
    return cameraFor(rect, view.viewport, ZOOM_RANGE);
};
