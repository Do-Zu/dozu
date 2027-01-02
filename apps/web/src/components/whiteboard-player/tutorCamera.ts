import { cameraFor, chooseFrame, visibleRect, visibleSize, type Camera, type Viewport } from './camera';
import { contains, union, type Rect } from './geometry';
import { makeTimeline, type Phase } from './engine';
import { arrowCrossings, layoutSession, ROW_WIDTH, type SceneLayout } from './layout';
import { boardAt, shownRect, type SceneState } from './scene';
import type { Licence, Session } from './types';
import { FONT, MIN_TEXT_PX, MIN_ZOOM } from './text';

/** The least zoom is where the smallest text is 14 px; the most is a close look at one thing. */
export const ZOOM_RANGE = { min: MIN_ZOOM, max: 1.4 } as const;

/**
 * While the help or the reason is told, what the sentence is about (or the answer and what it is joined to) may go down to the zoom
 * where the names of the parts are still 14 px (they are 18 px at 100%), rather than drop a thing that belongs with the others.
 * Smaller text, such as the label of an arrow, is then a little under 14 px.
 */
export const ASK_RANGE = { min: MIN_TEXT_PX / FONT.name, max: ZOOM_RANGE.max } as const;

export interface TutorView {
    layout: SceneLayout;
    scene: SceneState;
    phase: Phase;
    viewport: Viewport;
    /** With less movement the camera only cuts, and only when what is told is no longer in view. */
    reduced?: boolean;
    /** The camera as it is now (reduced motion keeps it while it still shows what is told). */
    previous?: Camera;
    /** While the sentence that helps or the reason is told: what to show (`askFrame.ts`), as large as the least zoom allows. It takes the place of what the sentence frames. */
    frame?: Rect[];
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
    const rect = view.frame?.length ? union(view.frame) : lookAt(view, view.viewport);
    if (view.reduced && view.previous) {
        const seen = visibleRect(view.previous, view.viewport);
        if (contains(seen, rect)) return view.previous;
    }
    const room = visibleSize(view.viewport);
    const range = view.frame?.length ? ASK_RANGE : ZOOM_RANGE;
    const fits = rect.w * range.min <= room.w && rect.h * range.min <= room.h;
    return cameraFor(rect, view.viewport, fits ? range : { min: LOWEST, max: ZOOM_RANGE.max });
};

/** The edges of the free part of a board of this size, as the board's bars and credit leave it. */
export const viewportFor = (board: { w: number; h: number }, bottom = 96): Viewport => ({ w: board.w, h: board.h, top: 36, bottom, left: 12, right: 12 });

/**
 * The width of a row of things for a board of this size. A wide row makes the whole picture larger, but puts the things
 * of one step far apart, so that the camera cannot frame them together at a readable size. The session is laid out at
 * several widths; each is scored by how much of what each step put on the board the camera can show together at the end
 * of the step, and then by how large the whole picture is. Chosen when the session is about to start, and kept, so that
 * nothing moves while it is told.
 */
/** How well a layout serves a board: how much of what each step put on the board the camera shows together at the step's end (times two), plus the zoom of the whole picture, less a penalty for crossing arrows. */
export const rowWidthScore = (session: Session, layout: SceneLayout, board: { w: number; h: number }, timeline = makeTimeline(session)): { score: number; share: number; overview: number } => {
    const viewport = viewportFor(board);
    const room = visibleSize(viewport);
    const { bounds } = layout;
    const overview = Math.min(OVERVIEW.max, (room.w * 0.9) / bounds.w, (room.h * 0.9) / bounds.h);
    let shown = 0;
    for (const step of timeline.steps) {
        const last = timeline.sentences[step.last];
        const scene = boardAt(session, layout, { g: last.g, shown: last.words.length, calm: true }, timeline);
        if (scene.recent.length === 0) {
            shown += 1;
            continue;
        }
        const frame = framed({ layout, scene, phase: 'ended' }, viewport);
        shown += scene.recent.filter((r) => frame.some((f) => contains(f, r))).length / scene.recent.length;
    }
    const share = timeline.steps.length ? shown / timeline.steps.length : 1;
    return { score: share * 2 + overview - arrowCrossings(layout) * 0.5, share, overview };
};

/** The row widths tried. */
export const ROW_WIDTHS = Array.from({ length: 13 }, (_, i) => 520 + i * 100);

export const pickRowWidth = (session: Session, board: { w: number; h: number }, licenceNames?: Record<Licence, string>, careful?: boolean): number => {
    if (!(board.w > 0 && board.h > 0)) return ROW_WIDTH;
    const timeline = makeTimeline(session);
    let best = ROW_WIDTH;
    let bestScore = -Infinity;
    for (const width of ROW_WIDTHS) {
        const layout = layoutSession(session, { rowWidth: width, licenceNames, careful });
        // a width where the layout reports a problem (a label with no clear place) is not one to tell a session on
        if (layout.issues.length) continue;
        const { score } = rowWidthScore(session, layout, board, timeline);
        if (score > bestScore + 0.005) {
            bestScore = score;
            best = width;
        }
    }
    return best;
};
