import { describe, expect, it } from 'vitest';
import { visibleRect, type Viewport } from '../camera';
import { contains, inflate, type Rect } from '../geometry';
import { layoutSession } from '../layout';
import { partsAtEnd } from '../questions';
import { IMMUNE_SAMPLES } from '../samples/immune';
import { boardAt } from '../scene';
import { makeTimeline } from '../engine';
import { pickRowWidth, tutorCamera } from '../tutorCamera';
import type { Session } from '../types';
import { generateSession } from './generate';

/** While a question is in play every part that can be tapped is in view, on a narrow panel too: nothing is cut. */
const BOARDS = [
    { name: 'lesson open', w: 632, h: 512 },
    { name: 'lesson hidden', w: 1016, h: 512 },
    { name: '600 px', w: 568, h: 440 },
    { name: '420 px', w: 396, h: 440 },
];
const viewportOf = (b: { w: number; h: number }): Viewport => ({ w: b.w, h: b.h, top: 36, bottom: 96, left: 12, right: 12 });
const SLOW = 30_000;

const sessions = (): { name: string; session: Session }[] => [
    { name: 'sample en', session: IMMUNE_SAMPLES.en.session },
    { name: 'sample vi', session: IMMUNE_SAMPLES.vi.session },
    ...(['en', 'vi'] as const).flatMap((lang) => [[3, 3], [6, 5]].map(([steps, per]) => ({ name: `${lang} ${steps}x${per}`, session: generateSession(lang, steps, per, 1) }))),
];

describe('the camera while a question is in play', () => {
    it('shows every part that can be tapped at the end of every step, on every panel width', () => {
        for (const { name, session } of sessions()) {
            const tl = makeTimeline(session);
            for (const board of BOARDS) {
                const vp = viewportOf(board);
                const layout = layoutSession(session, { rowWidth: pickRowWidth(session, board) });
                tl.steps.forEach((step, index) => {
                    const last = tl.sentences[step.last];
                    const scene = boardAt(session, layout, { g: last.g, shown: last.words.length, calm: true }, tl);
                    const askRects = partsAtEnd(session, index).map((part) => layout.targets[part.id]?.rect).filter((r): r is Rect => !!r);
                    if (askRects.length === 0) return;
                    const camera = tutorCamera({ layout, scene, phase: 'ended', viewport: vp, askRects });
                    const seen = inflate(visibleRect(camera, vp), 1);
                    askRects.forEach((rect) => expect(contains(seen, rect), `${name}, ${board.name}, step ${index + 1}`).toBe(true));
                    expect(camera.zoom).toBeGreaterThanOrEqual(0.1);
                });
            }
        }
    }, SLOW);

    it('keeps its place with reduced motion while every part is still in view', () => {
        const session = IMMUNE_SAMPLES.en.session;
        const tl = makeTimeline(session);
        const board = BOARDS[0];
        const vp = viewportOf(board);
        const layout = layoutSession(session, { rowWidth: pickRowWidth(session, board) });
        const last = tl.sentences[tl.steps[3].last];
        const scene = boardAt(session, layout, { g: last.g, shown: last.words.length, calm: true }, tl);
        const askRects = partsAtEnd(session, 3).map((part) => layout.targets[part.id].rect);
        const first = tutorCamera({ layout, scene, phase: 'ended', viewport: vp, askRects });
        expect(tutorCamera({ layout, scene, phase: 'ended', viewport: vp, askRects, reduced: true, previous: first })).toBe(first);
    });

    it('is the camera of the sentence when no question is in play', () => {
        const session = IMMUNE_SAMPLES.en.session;
        const tl = makeTimeline(session);
        const vp = viewportOf(BOARDS[0]);
        const layout = layoutSession(session, { rowWidth: pickRowWidth(session, BOARDS[0]) });
        const scene = boardAt(session, layout, { g: 2, shown: 3, calm: false }, tl);
        expect(tutorCamera({ layout, scene, phase: 'telling', viewport: vp, askRects: [] })).toEqual(tutorCamera({ layout, scene, phase: 'telling', viewport: vp }));
    });
});
