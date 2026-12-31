import { describe, expect, it } from 'vitest';
import { cameraFor, chooseView, toScreen, visibleRect, zoomToFit, type Viewport } from '../camera';
import { MIN_ZOOM } from '../text';

const view: Viewport = { w: 800, h: 500, top: 20, bottom: 60, left: 10, right: 10 };
const range = { min: MIN_ZOOM, max: 1.4 };

describe('the camera', () => {
    it('keeps the labels at least 14 px: the least zoom is 14 over the smallest text of the board', () => {
        expect(MIN_ZOOM * 16).toBeCloseTo(14, 5);
    });

    it('zooms in on a small thing, no further than the most allowed', () => {
        expect(zoomToFit({ x: 0, y: 0, w: 100, h: 50 }, view, range)).toBe(1.4);
    });

    it('zooms out to fit a big thing, no further than the least allowed', () => {
        const fits = zoomToFit({ x: 0, y: 0, w: 800, h: 300 }, view, range);
        expect(fits).toBeCloseTo((780 * 0.9) / 800, 3);
        expect(fits).toBeLessThan(1);
        expect(zoomToFit({ x: 0, y: 0, w: 5000, h: 5000 }, view, range)).toBe(MIN_ZOOM);
    });

    it('centres a thing in the free part of the view', () => {
        const rect = { x: 300, y: 100, w: 200, h: 100 };
        const camera = cameraFor(rect, view, range);
        const on = toScreen(rect, camera);
        expect(on.x + on.w / 2).toBeCloseTo(10 + 780 / 2, 0);
        expect(on.y + on.h / 2).toBeCloseTo(20 + 420 / 2, 0);
    });

    it('shows the top left part of what is too big for the view, so that what is read first is seen', () => {
        const rect = { x: 100, y: 50, w: 3000, h: 3000 };
        const camera = cameraFor(rect, view, range);
        expect(camera.zoom).toBe(MIN_ZOOM);
        const shown = visibleRect(camera, view);
        expect(shown.x).toBeLessThanOrEqual(rect.x);
        expect(shown.y).toBeLessThanOrEqual(rect.y);
        expect(shown.x + shown.w).toBeLessThan(rect.x + rect.w);
    });

    it('gives the same camera for the same rectangle and view, whatever came before', () => {
        const rect = { x: 12, y: 34, w: 456, h: 78 };
        expect(cameraFor(rect, view, range)).toEqual(cameraFor({ ...rect }, { ...view }, { ...range }));
    });

    it('turns a camera into screen places and back', () => {
        const camera = { x: 50, y: 30, zoom: 2 };
        expect(toScreen({ x: 10, y: 20, w: 5, h: 6 }, camera)).toEqual({ x: 70, y: 70, w: 10, h: 12 });
        const seen = visibleRect(camera, view);
        expect(toScreen(seen, camera).x).toBeCloseTo(view.left);
        expect(toScreen(seen, camera).w).toBeCloseTo(780);
    });
});

describe('what to show while something is told', () => {
    const near = { x: 0, y: 0, w: 200, h: 100 };
    const far = { x: 2000, y: 0, w: 200, h: 100 };

    it('shows nothing in particular when nothing is in focus', () => {
        expect(chooseView([], view, range)).toBeUndefined();
    });

    it('shows all the things in focus when they fit at the least zoom', () => {
        const a = { x: 0, y: 0, w: 300, h: 100 };
        const b = { x: 400, y: 0, w: 300, h: 100 };
        expect(chooseView([a, b], view, range)).toEqual({ x: 0, y: 0, w: 700, h: 100 });
    });

    it('lets the oldest go when the things in focus are too far apart, and keeps the newest', () => {
        expect(chooseView([near, far], view, range)).toEqual(far);
        expect(chooseView([far, near], view, range)).toEqual(near);
        const mid = { x: 2300, y: 0, w: 200, h: 100 };
        expect(chooseView([near, far, mid], view, range)).toEqual({ x: 2000, y: 0, w: 500, h: 100 });
    });
});
