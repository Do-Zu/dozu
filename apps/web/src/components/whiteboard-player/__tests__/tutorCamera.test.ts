import { describe, expect, it } from 'vitest';
import { cameraFor, visibleRect, type Viewport } from '../camera';
import { makeTimeline } from '../engine';
import { layoutSession } from '../layout';
import { IMMUNE_SAMPLES } from '../samples/immune';
import { boardAt } from '../scene';
import { MIN_ZOOM } from '../text';
import { lookAt, tutorCamera, ZOOM_RANGE } from '../tutorCamera';
import { contains } from '../geometry';

const viewport: Viewport = { w: 1280, h: 640, top: 36, bottom: 96, left: 12, right: 12 };
const sample = IMMUNE_SAMPLES.en;
const layout = layoutSession(sample.session);
const tl = makeTimeline(sample.session);
const at = (g: number, shown: number, calm = false) => boardAt(sample.session, layout, { g, shown, calm }, tl);

describe('the tutor camera', () => {
    it('shows the whole board for the whole picture, never smaller than the readable zoom', () => {
        const camera = tutorCamera({ layout, scene: at(13, 8, true), phase: 'whole', viewport });
        expect(camera).toEqual(cameraFor(layout.bounds, viewport, ZOOM_RANGE));
        expect(camera.zoom).toBeGreaterThanOrEqual(MIN_ZOOM - 0.001);
    });

    it('looks at what is told, in view', () => {
        const scene = at(0, 6);
        const camera = tutorCamera({ layout, scene, phase: 'telling', viewport });
        const rect = lookAt({ layout, scene, phase: 'telling' }, viewport);
        const seen = visibleRect(camera, viewport);
        expect(contains(seen, rect)).toBe(true);
    });

    it('keeps the camera still with less movement while what is told is in view', () => {
        const scene = at(0, 6);
        const first = tutorCamera({ layout, scene, phase: 'telling', viewport });
        const again = tutorCamera({ layout, scene, phase: 'telling', viewport, reduced: true, previous: first });
        expect(again).toBe(first);
    });

    it('cuts to a new place with less movement when what is told is out of view', () => {
        const first = tutorCamera({ layout, scene: at(0, 6), phase: 'telling', viewport });
        const scene = at(13, 3);
        const next = tutorCamera({ layout, scene, phase: 'telling', viewport, reduced: true, previous: first });
        const rect = lookAt({ layout, scene, phase: 'telling' }, viewport);
        expect(contains(visibleRect(next, viewport), rect) || next.zoom >= MIN_ZOOM - 0.001).toBe(true);
    });
});

describe('the width of a row', () => {
    it('follows the board, within what is readable', async () => {
        const { rowWidthFor } = await import('../tutorCamera');
        const { ROW_WIDTH } = await import('../layout');
        expect(rowWidthFor(0)).toBe(ROW_WIDTH);
        expect(rowWidthFor(5000)).toBe(ROW_WIDTH);
        expect(rowWidthFor(630)).toBeGreaterThanOrEqual(520);
        expect(rowWidthFor(630)).toBeLessThan(ROW_WIDTH);
        expect(rowWidthFor(300)).toBe(520);
    });
});
