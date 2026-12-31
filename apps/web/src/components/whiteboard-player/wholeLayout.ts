import { visibleSize, type Viewport } from './camera';
import { arrowCrossings, layoutSession, type Arrangement, type LayoutOptions, type SceneLayout } from './layout';
import type { Licence, Session } from './types';

/**
 * The arrangement of the final picture. The steps are told on one layout that never changes while they play; at the
 * end the same things are laid out again for the shape of the board, so that the whole picture is as large, and its
 * text as readable, as it can be: closer gaps, cards that give up some room, and whichever width of row gives the
 * largest picture. The order is the order of the steps, left to right and top to bottom, as before.
 */

/** Spacings tried, from roomy to close. */
export const WHOLE_ARRANGEMENTS: Arrangement[] = [
    { h: 64, v: 44, label: 36, compact: false },
    { h: 64, v: 44, label: 36, compact: true },
    { h: 40, v: 32, label: 28, compact: false },
    { h: 40, v: 32, label: 28, compact: true },
    { h: 28, v: 24, label: 24, compact: true },
];

/** The widths of row tried, in board units. */
const WIDTHS = Array.from({ length: 48 }, (_, i) => 300 + i * 50);
/** How many of the best arrangements by the things alone get their arrows routed too. */
const FINALISTS = 4;
/** The zoom is never taken past this; a picture that would be larger is left at its natural size. */
export const WHOLE_MAX_ZOOM = 1;
const AIR = 0.96;

/** The zoom at which a layout of this size fits in the free part of a board. */
export const zoomFor = (bounds: { w: number; h: number }, viewport: Viewport): number => {
    const room = visibleSize(viewport);
    return Math.min((room.w * AIR) / Math.max(1, bounds.w), (room.h * AIR) / Math.max(1, bounds.h));
};

export interface WholeChoice {
    layout: SceneLayout;
    arrangement: Arrangement;
    rowWidth: number;
    /** The zoom at which it fits, uncapped. */
    zoom: number;
}

/**
 * The best arrangement of a session for a board, by the zoom at which all of it fits. Arrangements that report a problem
 * are left out, and a crossing of arrows costs a little. Falls back to the usual layout when nothing is clean.
 */
export const arrangeWhole = (session: Session, viewport: Viewport, licenceNames?: Record<Licence, string>, careful?: LayoutOptions['careful']): WholeChoice => {
    const tries: { arrangement: Arrangement; rowWidth: number; zoom: number }[] = [];
    for (const arrangement of WHOLE_ARRANGEMENTS) {
        const seen = new Set<string>();
        for (const rowWidth of WIDTHS) {
            const rough = layoutSession(session, { rowWidth, arrangement, licenceNames, careful, rectsOnly: true });
            if (rough.issues.length || rough.nodes.length === 0) continue;
            const key = rough.nodes.map((n) => `${n.rect.x},${n.rect.y}`).join(';');
            if (seen.has(key)) continue;
            seen.add(key);
            tries.push({ arrangement, rowWidth, zoom: zoomFor(rough.bounds, viewport) });
        }
    }
    tries.sort((a, b) => b.zoom - a.zoom);
    let best: WholeChoice | undefined;
    let bestScore = -Infinity;
    for (const t of tries.slice(0, FINALISTS)) {
        const layout = layoutSession(session, { rowWidth: t.rowWidth, arrangement: t.arrangement, licenceNames, careful });
        if (layout.issues.length) continue;
        const zoom = zoomFor(layout.bounds, viewport);
        const score = zoom - arrowCrossings(layout) * 0.05;
        if (score > bestScore) {
            bestScore = score;
            best = { layout, arrangement: t.arrangement, rowWidth: t.rowWidth, zoom };
        }
    }
    if (best) return best;
    const layout = layoutSession(session, { licenceNames, careful });
    return { layout, arrangement: WHOLE_ARRANGEMENTS[0], rowWidth: 980, zoom: zoomFor(layout.bounds, viewport) };
};
