import { describe, expect, it } from 'vitest';
import { cameraFor, visibleRect, type Viewport } from '../camera';
import { makeTimeline } from '../engine';
import { contains, inflate } from '../geometry';
import { arrowCrossings, layoutSession } from '../layout';
import { IMMUNE_SAMPLES } from '../samples/immune';
import { boardAt } from '../scene';
import type { Session } from '../types';
import { MIN_ZOOM } from '../text';
import { framed, lookAt, pickRowWidth, ROW_WIDTHS, rowWidthScore, tutorCamera, ZOOM_RANGE } from '../tutorCamera';
import { generateSession } from './generate';

/** The free part of the board at 1280x800 with the lesson column open and hidden, and at 600 px wide. */
const BOARDS: { name: string; w: number; h: number }[] = [
    { name: 'lesson open', w: 632, h: 512 },
    { name: 'lesson hidden', w: 1016, h: 512 },
    { name: '600 px', w: 568, h: 440 },
];
const viewportOf = (b: { w: number; h: number }): Viewport => ({ w: b.w, h: b.h, top: 36, bottom: 96, left: 12, right: 12 });

const sessions = (): { name: string; session: Session }[] => {
    const out = [
        { name: 'sample en', session: IMMUNE_SAMPLES.en.session },
        { name: 'sample vi', session: IMMUNE_SAMPLES.vi.session },
    ];
    for (const lang of ['en', 'vi'] as const) for (const [steps, per] of [[1, 2], [3, 3], [6, 5]]) for (const seed of [1]) out.push({ name: `${lang} ${steps}x${per} #${seed}`, session: generateSession(lang, steps, per, seed) });
    return out;
};

const sample = IMMUNE_SAMPLES.en;

/** These two lay out every session on every board: about 2 s alone, but over the 5 s limit when the computer is busy with other suites. */
const SLOW = 30_000;

/** The layout the player makes for a board: the row width that shows the whole picture largest. */
const widths = new Map<string, number>();
const layoutFor = (name: string, session: Session, board: { name: string; w: number; h: number }) => {
    const key = `${name}|${board.name}`;
    if (!widths.has(key)) widths.set(key, pickRowWidth(session, board));
    return layoutSession(session, { rowWidth: widths.get(key) });
};

describe('the tutor camera', () => {
    it('frames what is told, in view and not cut, at every sentence, on every board', () => {
        for (const { name, session } of sessions()) {
            const tl = makeTimeline(session);
            for (const board of BOARDS) {
                const vp = viewportOf(board);
                const layout = layoutFor(name, session, board);
                for (const flat of tl.sentences) {
                    for (const shown of [0, Math.floor(flat.words.length / 2), flat.words.length]) {
                        const scene = boardAt(session, layout, { g: flat.g, shown, calm: false }, tl);
                        const camera = tutorCamera({ layout, scene, phase: 'telling', viewport: vp });
                        const seen = inflate(visibleRect(camera, vp), 1);
                        for (const rect of framed({ layout, scene, phase: 'telling' }, vp)) expect(contains(seen, rect), `${name}, ${board.name}, sentence ${flat.g + 1}, ${shown} words`).toBe(true);
                    }
                }
            }
        }
     }, SLOW);

    it('at the end of a step frames what the step put on the board, in view and not cut, on every board', () => {
        for (const { name, session } of sessions()) {
            const tl = makeTimeline(session);
            for (const board of BOARDS) {
                const vp = viewportOf(board);
                const layout = layoutFor(name, session, board);
                tl.steps.forEach((step, i) => {
                    const last = tl.sentences[step.last];
                    const scene = boardAt(session, layout, { g: last.g, shown: last.words.length, calm: true }, tl);
                    expect(scene.focus, 'calm has no focus').toEqual([]);
                    expect(scene.focusRects, 'calm has no focus').toEqual([]);
                    const camera = tutorCamera({ layout, scene, phase: 'ended', viewport: vp });
                    const seen = inflate(visibleRect(camera, vp), 1);
                    const rects = framed({ layout, scene, phase: 'ended' }, vp);
                    expect(rects.length, `${name}, step ${i + 1}`).toBeGreaterThan(0);
                    for (const rect of rects) expect(contains(seen, rect), `${name}, ${board.name}, end of step ${i + 1}`).toBe(true);
                });
            }
        }
    });

    it('frames the newest thing of the step that ended, with its arrow, not only the arrow', () => {
        const layout = layoutFor('sample en', sample.session, BOARDS[0]);
        const tl = makeTimeline(sample.session);
        const last = tl.sentences[tl.steps[1].last];
        const scene = boardAt(sample.session, layout, { g: last.g, shown: last.words.length, calm: true }, tl);
        const vp = viewportOf(BOARDS[0]);
        const memory = layout.targets.memory.rect;
        const rect = lookAt({ layout, scene, phase: 'ended' }, vp);
        expect(contains(rect, memory)).toBe(true);
        const arrow = layout.edges.find((e) => e.kind === 'connect' && e.to === 'memory');
        expect(arrow).toBeDefined();
        expect(rect.w).toBeGreaterThan(arrow!.labelRect ? 0 : memory.w - 1);
        expect(rect.w * rect.h).toBeGreaterThan(memory.w * memory.h);
    });

    it('at the end of the step where the real virus meets the memory cells, shows both, whatever else the step touched first', () => {
        for (const lang of ['en', 'vi'] as const) {
            const session = IMMUNE_SAMPLES[lang].session;
            const tl = makeTimeline(session);
            for (const board of BOARDS) {
                const vp = viewportOf(board);
                const layout = layoutFor(`sample ${lang}`, session, board);
                const last = tl.sentences[tl.steps[2].last];
                const scene = boardAt(session, layout, { g: last.g, shown: last.words.length, calm: true }, tl);
                const rects = framed({ layout, scene, phase: 'ended' }, vp);
                for (const id of ['virus', 'memory']) expect(rects.some((r) => contains(r, layout.targets[id].rect)), `${lang}, ${board.name}: ${id}`).toBe(true);
            }
        }
    });

    it('shows the whole board for the whole picture, all of it in view, even below the readable zoom', () => {
        for (const { name, session } of sessions()) {
            const tl = makeTimeline(session);
            const last = tl.sentences[tl.sentences.length - 1];
            for (const board of BOARDS) {
                const vp = viewportOf(board);
                const layout = layoutFor(name, session, board);
                const scene = boardAt(session, layout, { g: last.g, shown: last.words.length, calm: true }, tl);
                const camera = tutorCamera({ layout, scene, phase: 'whole', viewport: vp });
                expect(contains(inflate(visibleRect(camera, vp), 1), layout.bounds), `${name}, ${board.name}`).toBe(true);
            }
        }
    });

    it('keeps the camera still with less movement while what is told is in view', () => {
        const layout = layoutSession(sample.session);
        const tl = makeTimeline(sample.session);
        const vp = viewportOf(BOARDS[1]);
        const scene = boardAt(sample.session, layout, { g: 0, shown: 6, calm: false }, tl);
        const first = tutorCamera({ layout, scene, phase: 'telling', viewport: vp });
        const again = tutorCamera({ layout, scene, phase: 'telling', viewport: vp, reduced: true, previous: first });
        expect(again).toBe(first);
    });

    it('cuts to a new place with less movement when what is told is out of view', () => {
        const layout = layoutSession(sample.session);
        const tl = makeTimeline(sample.session);
        const vp = viewportOf(BOARDS[1]);
        const first = tutorCamera({ layout, scene: boardAt(sample.session, layout, { g: 0, shown: 6, calm: false }, tl), phase: 'telling', viewport: vp });
        const scene = boardAt(sample.session, layout, { g: 13, shown: 3, calm: false }, tl);
        const next = tutorCamera({ layout, scene, phase: 'telling', viewport: vp, reduced: true, previous: first });
        expect(next).not.toBe(first);
        expect(contains(inflate(visibleRect(next, vp), 1), lookAt({ layout, scene, phase: 'telling' }, vp))).toBe(true);
    });

    it('never zooms in on the tutor below the readable size unless a thing could not be shown whole', () => {
        const layout = layoutFor('sample en', sample.session, BOARDS[0]);
        const tl = makeTimeline(sample.session);
        const vp = viewportOf(BOARDS[0]);
        for (const flat of tl.sentences) {
            const scene = boardAt(sample.session, layout, { g: flat.g, shown: flat.words.length, calm: false }, tl);
            expect(tutorCamera({ layout, scene, phase: 'telling', viewport: vp }).zoom).toBeGreaterThanOrEqual(MIN_ZOOM - 0.001);
        }
        expect(ZOOM_RANGE.min).toBe(MIN_ZOOM);
        expect(cameraFor(layout.bounds, vp, ZOOM_RANGE).zoom).toBeGreaterThan(0);
    });
});

describe('the width of a row', () => {
    it('is the one that serves the board best of those tried, and shows what a step just told together at its end', () => {
        for (const lang of ['en', 'vi'] as const) {
            const session = IMMUNE_SAMPLES[lang].session;
            for (const board of BOARDS) {
                const score = (w: number) => rowWidthScore(session, layoutSession(session, { rowWidth: w }), board).score;
                const picked = pickRowWidth(session, board);
                for (const w of ROW_WIDTHS) expect(score(picked), `${lang}, ${board.name}, ${w}`).toBeGreaterThanOrEqual(score(w) - 0.006);
                expect(rowWidthScore(session, layoutSession(session, { rowWidth: picked }), board).share, `${lang}, ${board.name}`).toBeGreaterThan(0.7);
            }
        }
     }, SLOW);

    it('is one where no arrow crosses another, for the sample in both languages, on every board', () => {
        for (const lang of ['en', 'vi'] as const) {
            for (const board of BOARDS) {
                const session = IMMUNE_SAMPLES[lang].session;
                expect(arrowCrossings(layoutSession(session, { rowWidth: pickRowWidth(session, board) })), `${lang}, ${board.name}`).toBe(0);
            }
        }
    });

    it('is one where the layout has no problem, for the sample in both languages, on every board', () => {
        for (const lang of ['en', 'vi'] as const) {
            for (const board of BOARDS) {
                const session = IMMUNE_SAMPLES[lang].session;
                expect(layoutSession(session, { rowWidth: pickRowWidth(session, board) }).issues, `${lang}, ${board.name}`).toEqual([]);
            }
        }
    });

    it('is the default when the board has no size yet', () => {
        expect(pickRowWidth(sample.session, { w: 0, h: 0 })).toBe(980);
    });
});
