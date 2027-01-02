import { describe, expect, it } from 'vitest';
import { zoomToFit, type Viewport } from '../camera';
import { askShow, dimScene, helpShow, whyShow, type FrameArrow, type FrameThing } from '../askFrame';
import { initialState, makeTimeline, reduce, type Action, type PlayerState } from '../engine';
import type { Rect } from '../geometry';
import { layoutSession } from '../layout';
import { playableQuestions } from '../questions';
import { IMMUNE_SAMPLES } from '../samples/immune';
import { boardAt } from '../scene';
import { MIN_ZOOM } from '../text';
import { ASK_RANGE, pickRowWidth, ZOOM_RANGE } from '../tutorCamera';

/**
 * What is shown while the sentence that helps is told, and while the reason is: the things that matter, as large as the
 * steps' least zoom allows, and the rest dimmed and left out of the frame (docs/whiteboard-step-questions.md, rule 4).
 */

// the free part is 608 x 380: at the least zoom of the steps (0.875) and with a little air, 625 x 390 board units fit; at the least zoom
// of the help and the reason (names of 14 px, 0.778), 703 x 439
const vp: Viewport = { w: 632, h: 512, top: 36, bottom: 96, left: 12, right: 12 };
const thing = (id: string, x: number, y: number, w = 160, h = 60): FrameThing => ({ id, rect: { x, y, w, h } });
const arrow = (id: string, from: string, to: string, box: Rect): FrameArrow => ({ id, from, to, box });
const union = (rects: Rect[]): Rect => {
    const x = Math.min(...rects.map((r) => r.x));
    const y = Math.min(...rects.map((r) => r.y));
    return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
};
const readable = (frame: Rect[], least: number = ASK_RANGE.min) => zoomToFit(union(frame), vp, { min: 0, max: 9 }) >= least - 1e-9;

describe('the help: what the sentence that helps is about, then the part that was missed', () => {
    const a = thing('a', 0, 0);
    const b = thing('b', 300, 0);

    it('frames the things of the sentence, and the missed part when everything still fits', () => {
        const missed = thing('m', 0, 150);
        const show = helpShow({ told: [a, b], toldArrows: [], missed }, vp)!;
        expect(show.bright).toEqual(['a', 'b', 'm']);
        expect(show.frame).toHaveLength(3);
        expect(readable(show.frame)).toBe(true);
    });

    it('goes down to the zoom where names are 14 px for the things of the sentence, rather than leave one out', () => {
        // 680 units wide: too wide for the steps' least zoom (625), fits at 0.778 (703)
        const far = thing('far', 520, 0);
        const show = helpShow({ told: [a, far], toldArrows: [], missed: undefined }, vp)!;
        expect(show.bright).toEqual(['a', 'far']);
        expect(readable(show.frame)).toBe(true);
        expect(readable(show.frame, ZOOM_RANGE.min)).toBe(false);
    });

    it('adds the missed part only if it fits at the steps\' least zoom, though it would at the lower one', () => {
        const far = thing('far', 520, 0);
        // the things alone need 0.778: the missed part beside them fits there, but not at 0.875
        const show = helpShow({ told: [a, far], toldArrows: [], missed: thing('m', 0, 100) }, vp)!;
        expect(show.bright).toEqual(['a', 'far']);
        // beside things that fit at the steps' least zoom, it is added
        expect(helpShow({ told: [a, b], toldArrows: [], missed: thing('m', 0, 100) }, vp)!.bright).toEqual(['a', 'b', 'm']);
    });

    it('leaves the missed part out when it would not fit readably beside them', () => {
        const missed = thing('m', 0, 900);
        const show = helpShow({ told: [a, b], toldArrows: [], missed }, vp)!;
        expect(show.bright).toEqual(['a', 'b']);
        expect(show.frame.map((r) => r.y)).toEqual([0, 0]);
    });

    it('needs no room for the missed part when it is one of the things', () => {
        const show = helpShow({ told: [a, b], toldArrows: [], missed: b }, vp)!;
        expect(show.bright).toEqual(['a', 'b']);
    });

    it('keeps the newest things when the sentence has more than fit, as the tutor does while it tells', () => {
        const wide = [thing('w1', 0, 0), thing('w2', 400, 0), thing('w3', 800, 0)];
        const show = helpShow({ told: wide, toldArrows: [], missed: undefined }, vp)!;
        expect(show.bright).toEqual(['w2', 'w3']);
        expect(readable(show.frame)).toBe(true);
    });

    it('shows one thing alone when it is too big to be readable at the least zoom', () => {
        const big = thing('big', 0, 0, 900, 300);
        const show = helpShow({ told: [big], toldArrows: [], missed: thing('m', 0, 320) }, vp)!;
        expect(show.bright).toEqual(['big']);
        expect(show.frame).toEqual([big.rect]);
    });

    it('frames the arrows of the sentence when they fit with the things, and not when they would cost the things', () => {
        const near = arrow('e1', 'a', 'b', { x: 160, y: 10, w: 140, h: 40 });
        const far = arrow('e2', 'a', 'b', { x: -300, y: 500, w: 900, h: 20 });
        const show = helpShow({ told: [a, b], toldArrows: [near, far], missed: undefined }, vp)!;
        expect(show.arrows).toEqual(['e1']);
        expect(show.bright).toEqual(['a', 'b']);
        expect(readable(show.frame)).toBe(true);
    });

    it('has nothing to frame when the sentence is about nothing, and nothing was missed', () => {
        expect(helpShow({ told: [], toldArrows: [], missed: undefined }, vp)).toBeUndefined();
    });

    it('frames the missed part alone when the sentence is about nothing', () => {
        const missed = thing('m', 40, 40);
        expect(helpShow({ told: [], toldArrows: [], missed }, vp)!.bright).toEqual(['m']);
    });
});

describe('the reason: the answer, then the things its arrows join it to', () => {
    const answer = thing('ans', 200, 150);

    it('frames the answer alone when nothing is joined to it', () => {
        const show = whyShow({ answer, joined: [] }, vp);
        expect(show.bright).toEqual(['ans']);
        expect(show.frame).toEqual([answer.rect]);
    });

    it('adds what is joined to it, nearest first, as many as fit readably', () => {
        const near = thing('near', 200, 290);
        const mid = thing('mid', 0, 150);
        const far = thing('far', 1400, 150);
        const joined = [
            { thing: far, arrow: arrow('e3', 'ans', 'far', { x: 360, y: 170, w: 1040, h: 20 }) },
            { thing: mid, arrow: arrow('e2', 'mid', 'ans', { x: 160, y: 170, w: 40, h: 20 }) },
            { thing: near, arrow: arrow('e1', 'ans', 'near', { x: 260, y: 210, w: 20, h: 80 }) },
        ];
        const show = whyShow({ answer, joined }, vp);
        expect(show.bright).toEqual(['ans', 'near', 'mid']);
        expect(show.arrows).toEqual(['e1', 'e2']);
        expect(readable(show.frame)).toBe(true);
    });

    it('never goes below the least zoom for the sake of more things, unless the answer alone is too big', () => {
        const many = Array.from({ length: 6 }, (_, i) => ({ thing: thing(`t${i}`, 220 * (i + 1), 150), arrow: arrow(`e${i}`, 'ans', `t${i}`, { x: 360 + 220 * i, y: 170, w: 60, h: 20 }) }));
        const show = whyShow({ answer, joined: many }, vp);
        expect(show.bright.length).toBeGreaterThan(1);
        expect(show.bright.length).toBeLessThan(7);
        expect(readable(show.frame)).toBe(true);
        const big = thing('big', 0, 0, 1200, 500);
        expect(whyShow({ answer: big, joined: many }, vp).frame).toEqual([big.rect]);
    });

    it('goes down to the zoom where names are 14 px for what the answer is joined to', () => {
        const wide = { thing: thing('t', 520, 0), arrow: arrow('e', 'ans', 't', { x: 160, y: 20, w: 360, h: 20 }) };
        const show = whyShow({ answer: thing('ans', 0, 0), joined: [wide] }, vp);
        expect(show.bright).toEqual(['ans', 't']);
        expect(readable(show.frame)).toBe(true);
        expect(readable(show.frame, ZOOM_RANGE.min)).toBe(false);
    });

    it('leaves out the arrow of a thing that was left out', () => {
        const far = thing('far', 1400, 150);
        const show = whyShow({ answer, joined: [{ thing: far, arrow: arrow('e', 'ans', 'far', { x: 360, y: 170, w: 1040, h: 20 }) }] }, vp);
        expect(show.arrows).toEqual([]);
    });
});

describe('the things and arrows that are on the board at that moment, for the checked sample', () => {
    const tap = (state: PlayerState, actions: Action[], tl: ReturnType<typeof makeTimeline>) => actions.reduce((s, a) => reduce(tl, s, a), state);

    for (const lang of ['en', 'vi'] as const) {
        const sample = IMMUNE_SAMPLES[lang];
        const session = sample.session;
        const tl = makeTimeline(session, false, playableQuestions(session, sample.questions));
        const board = { w: 632, h: 512 };
        const layout = layoutSession(session, { rowWidth: pickRowWidth(session, board) });

        sample.questions.forEach((question, step) => {
            if (!question) return;
            const toEnd = (state: PlayerState) => tap(state, [{ type: 'jump', step }, ...Array.from({ length: tl.steps[step].last - tl.steps[step].first + 1 }, () => ({ type: 'finish' }) as Action)], tl);
            const asking = toEnd(initialState());
            const real = tl.questions[step]!;
            const wrong = real.parts.find((p) => p.id !== real.answer)!.id;
            const position = (s: PlayerState) => ({ g: s.g, shown: tl.sentences[s.g].words.length, calm: true });

            it(`${lang}, step ${step + 1}: the help frames something readable that is on the board`, () => {
                const helping = tap(asking, [{ type: 'tap', id: wrong }], tl);
                expect(helping.beat).toBe('help');
                const scene = boardAt(session, layout, position(helping), tl);
                const show = askShow({ session, layout, timeline: tl, state: helping, scene, viewport: vp })!;
                expect(show.frame.length).toBeGreaterThan(0);
                show.bright.forEach((id) => expect(scene.nodes[id], `${id} is on the board`).toBeDefined());
                if (show.frame.length > 1) expect(readable(show.frame)).toBe(true);
            });

            it(`${lang}, step ${step + 1}: the reason frames the answer and only what is joined to it, on the board`, () => {
                const done = tap(asking, [{ type: 'showAnswer' }], tl);
                expect(done.beat).toBe('why');
                const scene = boardAt(session, layout, position(done), tl);
                const show = askShow({ session, layout, timeline: tl, state: done, scene, viewport: vp })!;
                expect(show.bright[0]).toBe(layout.targets[real.answer].node);
                show.bright.forEach((id) => expect(scene.nodes[id]).toBeDefined());
                for (const id of show.arrows) {
                    const edge = layout.edges.find((e) => e.id === id)!;
                    expect(scene.edges.some((e) => e.id === id)).toBe(true);
                    expect([layout.targets[edge.from].node, layout.targets[edge.to].node]).toContain(show.bright[0]);
                    expect(show.bright).toContain(layout.targets[edge.from].node);
                    expect(show.bright).toContain(layout.targets[edge.to].node);
                }
                if (show.frame.length > 1) expect(readable(show.frame)).toBe(true);
            });
        });
    }

    it('is nothing while the question waits or a sentence is told', () => {
        const sample = IMMUNE_SAMPLES.en;
        const tl = makeTimeline(sample.session, false, playableQuestions(sample.session, sample.questions));
        const layout = layoutSession(sample.session, { rowWidth: 820 });
        const state = reduce(tl, initialState(), { type: 'start' });
        const scene = boardAt(sample.session, layout, { g: 0, shown: 2, calm: false }, tl);
        expect(askShow({ session: sample.session, layout, timeline: tl, state, scene, viewport: vp })).toBeUndefined();
    });
});

describe('what is dimmed', () => {
    const sample = IMMUNE_SAMPLES.en;
    const tl = makeTimeline(sample.session, false, playableQuestions(sample.session, sample.questions));
    const layout = layoutSession(sample.session, { rowWidth: 820 });
    const last = tl.sentences[tl.steps[1].last];
    const scene = boardAt(sample.session, layout, { g: last.g, shown: last.words.length, calm: true }, tl);
    const ids = Object.keys(scene.nodes);

    it('dims every thing that is not bright, and an arrow unless both its ends are bright or it is lit', () => {
        const out = dimScene(scene, layout, { frame: [], bright: [ids[0]], arrows: [] });
        expect(out.nodes[ids[0]].dim).toBe(false);
        ids.slice(1).forEach((id) => expect(out.nodes[id].dim).toBe(true));
        out.edges.forEach((e) => expect(e.dim).toBe(true));
        // a lit arrow is not dimmed
        const edge = scene.edges[0];
        if (edge) expect(dimScene(scene, layout, { frame: [], bright: [ids[0]], arrows: [edge.id] }).edges.find((e) => e.id === edge.id)!.dim).toBe(false);
    });

    it('does not change the scene it was given', () => {
        const before = JSON.stringify(scene);
        dimScene(scene, layout, { frame: [], bright: [], arrows: [] });
        expect(JSON.stringify(scene)).toBe(before);
    });
});

describe('the least zoom', () => {
    it('is the one of the steps', () => {
        expect(ZOOM_RANGE.min).toBe(MIN_ZOOM);
    });
});
