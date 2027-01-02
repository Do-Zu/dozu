import { describe, expect, it } from 'vitest';
import { askShow } from '../askFrame';
import { visibleRect, type Viewport } from '../camera';
import { initialState, makeTimeline, reduce, type Action, type PlayerState } from '../engine';
import { contains, inflate, union } from '../geometry';
import { layoutSession } from '../layout';
import { playableQuestions } from '../questions';
import { IMMUNE_SAMPLES } from '../samples/immune';
import { boardAt } from '../scene';
import { ASK_RANGE, pickRowWidth, tutorCamera, ZOOM_RANGE } from '../tutorCamera';
import { generateSession } from './generate';

/** While the help or the reason is told, the camera frames what matters at a readable zoom (rule 4), on every panel width. */
const BOARDS = [
    { name: 'lesson open', w: 632, h: 512 },
    { name: 'lesson hidden', w: 1016, h: 512 },
    { name: '600 px', w: 568, h: 440 },
    { name: '420 px', w: 396, h: 440 },
];
const viewportOf = (b: { w: number; h: number }): Viewport => ({ w: b.w, h: b.h, top: 36, bottom: 96, left: 12, right: 12 });
const SLOW = 30_000;

describe('the camera while the help or the reason is told', () => {
    for (const lang of ['en', 'vi'] as const) {
        const sample = IMMUNE_SAMPLES[lang];
        const session = sample.session;
        const tl = makeTimeline(session, false, playableQuestions(session, sample.questions));
        const run = (actions: Action[], from: PlayerState) => actions.reduce((s, a) => reduce(tl, s, a), from);

        it(`${lang}: frames something readable, and all of it, at the end of every question's step on every panel width`, () => {
            tl.questions.forEach((question, step) => {
                if (!question) return;
                const told = run([{ type: 'jump', step }, ...Array.from({ length: tl.steps[step].last - tl.steps[step].first + 1 }, () => ({ type: 'finish' }) as Action)], initialState());
                const wrong = question.parts.find((p) => p.id !== question.answer)!.id;
                for (const board of BOARDS) {
                    const vp = viewportOf(board);
                    const layout = layoutSession(session, { rowWidth: pickRowWidth(session, board) });
                    for (const state of [run([{ type: 'tap', id: wrong }], told), run([{ type: 'showAnswer' }], told)]) {
                        const last = tl.sentences[state.g];
                        const scene = boardAt(session, layout, { g: last.g, shown: last.words.length, calm: true }, tl);
                        const show = askShow({ session, layout, timeline: tl, state, scene, viewport: vp });
                        if (!show) continue;
                        const camera = tutorCamera({ layout, scene, phase: 'telling', viewport: vp, frame: show.frame });
                        const seen = inflate(visibleRect(camera, vp), 1);
                        const where = `${lang}, ${board.name}, step ${step + 1}, ${state.beat}`;
                        show.frame.forEach((rect) => expect(contains(seen, rect), where).toBe(true));
                        // never below the least zoom of the steps, unless one thing alone is too big
                        const whole = union(show.frame);
                        const tooBig = whole.w * ASK_RANGE.min > vp.w - vp.left - vp.right || whole.h * ASK_RANGE.min > vp.h - vp.top - vp.bottom;
                        if (!tooBig) expect(camera.zoom, where).toBeGreaterThanOrEqual(ASK_RANGE.min - 0.001);
                        // what is too big to read is one thing alone, shown whole
                        else expect(show.frame, where).toHaveLength(1);
                        expect(camera.zoom, where).toBeGreaterThanOrEqual(0.25);
                    }
                }
            });
        }, SLOW);
    }

    it('frames one thing that is too big to read whole, smaller, rather than cut it', () => {
        const session = IMMUNE_SAMPLES.en.session;
        const tl = makeTimeline(session);
        const vp = viewportOf(BOARDS[3]);
        const layout = layoutSession(session, { rowWidth: pickRowWidth(session, BOARDS[3]) });
        const scene = boardAt(session, layout, { g: 2, shown: 3, calm: true }, tl);
        const big = { x: 0, y: 0, w: 700, h: 400 };
        const camera = tutorCamera({ layout, scene, phase: 'telling', viewport: vp, frame: [big] });
        expect(camera.zoom).toBeLessThan(ASK_RANGE.min);
        expect(contains(inflate(visibleRect(camera, vp), 1), big)).toBe(true);
    });

    it('goes down to the zoom where names are 14 px for a frame the steps\' least zoom would not hold, and not below', () => {
        const session = IMMUNE_SAMPLES.en.session;
        const tl = makeTimeline(session);
        const vp = viewportOf(BOARDS[0]);
        const layout = layoutSession(session, { rowWidth: pickRowWidth(session, BOARDS[0]) });
        const scene = boardAt(session, layout, { g: 2, shown: 3, calm: true }, tl);
        // 680 x 100 units in a free part of 608 x 380: 0.875 needs 625, 0.778 holds 703
        const frame = [{ x: 0, y: 0, w: 160, h: 100 }, { x: 520, y: 0, w: 160, h: 100 }];
        const camera = tutorCamera({ layout, scene, phase: 'telling', viewport: vp, frame });
        expect(camera.zoom).toBeLessThan(ZOOM_RANGE.min);
        expect(camera.zoom).toBeGreaterThanOrEqual(ASK_RANGE.min - 0.001);
        expect(contains(inflate(visibleRect(camera, vp), 1), union(frame))).toBe(true);
        expect(ASK_RANGE.min).toBeCloseTo(14 / 18, 5);
    });

    it('keeps its place with reduced motion while the frame is still in view', () => {
        const session = IMMUNE_SAMPLES.en.session;
        const tl = makeTimeline(session);
        const vp = viewportOf(BOARDS[0]);
        const layout = layoutSession(session, { rowWidth: pickRowWidth(session, BOARDS[0]) });
        const scene = boardAt(session, layout, { g: 2, shown: 3, calm: true }, tl);
        const frame = [layout.targets[Object.keys(scene.nodes)[0]].rect];
        const first = tutorCamera({ layout, scene, phase: 'telling', viewport: vp, frame });
        expect(tutorCamera({ layout, scene, phase: 'telling', viewport: vp, frame, reduced: true, previous: first })).toBe(first);
    });

    it('is the camera of the sentence when there is no frame', () => {
        const session = IMMUNE_SAMPLES.en.session;
        const tl = makeTimeline(session);
        const vp = viewportOf(BOARDS[0]);
        const layout = layoutSession(session, { rowWidth: pickRowWidth(session, BOARDS[0]) });
        const scene = boardAt(session, layout, { g: 2, shown: 3, calm: false }, tl);
        expect(tutorCamera({ layout, scene, phase: 'telling', viewport: vp, frame: [] })).toEqual(tutorCamera({ layout, scene, phase: 'telling', viewport: vp }));
    });

    it('is not used by the generated sessions with no question', () => {
        const session = generateSession('en', 3, 3, 1);
        expect(makeTimeline(session).questions).toEqual([]);
    });
});
