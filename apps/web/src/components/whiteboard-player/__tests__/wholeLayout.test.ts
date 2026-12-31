import { describe, expect, it } from 'vitest';
import { cameraFor, visibleRect, type Viewport } from '../camera';
import { contains, inflate, right } from '../geometry';
import { layoutSession, STEP_ARRANGEMENT, type SceneLayout } from '../layout';
import { IMMUNE_SAMPLES } from '../samples/immune';
import type { Session } from '../types';
import { arrangeWhole, WHOLE_ARRANGEMENTS, zoomFor } from '../wholeLayout';
import { generateSession } from './generate';
import { check } from './promises';

/** The free part of the board in the final picture: the controls row is gone, so it is taller than during the steps. */
const BOARDS: { name: string; viewport: Viewport }[] = [
    { name: 'lesson hidden', viewport: { w: 1016, h: 502, top: 36, bottom: 82, left: 12, right: 12 } },
    { name: 'lesson open', viewport: { w: 632, h: 502, top: 36, bottom: 82, left: 12, right: 12 } },
    { name: '600 px', viewport: { w: 568, h: 470, top: 36, bottom: 150, left: 12, right: 12 } },
];

const sessions = (): { name: string; session: Session }[] => [
    { name: 'sample en', session: IMMUNE_SAMPLES.en.session },
    { name: 'sample vi', session: IMMUNE_SAMPLES.vi.session },
    { name: 'generated en 3x3', session: generateSession('en', 3, 3, 1) },
    { name: 'generated vi 4x4', session: generateSession('vi', 4, 4, 2) },
    { name: 'generated en 6x5', session: generateSession('en', 6, 5, 3) },
];

/** Whether the things stand in the order of the session, left to right and top to bottom. */
const readsInOrder = (layout: SceneLayout) => {
    const hosted = new Set(layout.nodes.flatMap((n) => (n.kind === 'strip' && n.host ? [n.id] : [])));
    const nodes = layout.nodes.filter((n) => !hosted.has(n.id));
    for (let i = 1; i < nodes.length; i++) {
        const [a, b] = [nodes[i - 1].rect, nodes[i].rect];
        const nextRow = b.y + b.h / 2 > a.y + a.h / 2 && b.y >= a.y - 1;
        const sameRow = b.x >= right(a) - 0.5;
        expect(nextRow || sameRow, `${nodes[i - 1].id} then ${nodes[i].id}`).toBe(true);
    }
};

describe('the arrangement of the final picture', () => {
    for (const { name, session } of sessions()) {
        for (const board of BOARDS) {
            it(`${name}, ${board.name}: keeps every promise of the layout, reads in order and fits in view`, () => {
                const choice = arrangeWhole(session, board.viewport);
                check(choice.layout);
                readsInOrder(choice.layout);
                const camera = cameraFor(choice.layout.bounds, board.viewport, { min: 0.1, max: 1 });
                expect(contains(inflate(visibleRect(camera, board.viewport), 1), choice.layout.bounds)).toBe(true);
            });
        }
    }

    it('has the same things as the step layout, in the same order, with the same arrows', () => {
        for (const { session } of sessions()) {
            const step = layoutSession(session);
            const whole = arrangeWhole(session, BOARDS[0].viewport).layout;
            expect(whole.nodes.map((n) => n.id)).toEqual(step.nodes.map((n) => n.id));
            expect(whole.edges.map((e) => e.id)).toEqual(step.edges.map((e) => e.id));
            expect(Object.keys(whole.targets).sort()).toEqual(Object.keys(step.targets).sort());
        }
    });

    it('keeps the maker and the licence of every picture, and drops nothing', () => {
        for (const lang of ['en', 'vi'] as const) {
            const session = IMMUNE_SAMPLES[lang].session;
            const step = layoutSession(session);
            for (const board of BOARDS) {
                const whole = arrangeWhole(session, board.viewport).layout;
                whole.nodes.forEach((n, i) => {
                    const was = step.nodes[i];
                    if (n.kind === 'picture' && was.kind === 'picture') expect(n.creditLines.join(' ')).toBe(was.creditLines.join(' '));
                    if (n.kind === 'strip' && was.kind === 'strip') expect(n.chips.map((c) => c.label)).toEqual(was.chips.map((c) => c.label));
                    if (n.kind === 'compare' && was.kind === 'compare') expect(n.cards.map((c) => c.lines.join(' '))).toEqual(was.cards.map((c) => c.lines.join(' ')));
                });
            }
        }
    });

    it('is larger than the step layout would be, on every board, and never smaller than it', () => {
        for (const { session } of sessions()) {
            for (const board of BOARDS) {
                const step = zoomFor(layoutSession(session).bounds, board.viewport);
                expect(arrangeWhole(session, board.viewport).zoom).toBeGreaterThanOrEqual(step - 0.001);
            }
        }
    });

    it('does not move anything of the step layout: laying the session out for the steps again gives the same result', () => {
        const session = IMMUNE_SAMPLES.en.session;
        const before = layoutSession(session, { rowWidth: 980, arrangement: STEP_ARRANGEMENT });
        arrangeWhole(session, BOARDS[0].viewport);
        expect(layoutSession(session, { rowWidth: 980, arrangement: STEP_ARRANGEMENT })).toEqual(before);
    });

    it('is tried in several spacings, from roomy to close', () => {
        expect(WHOLE_ARRANGEMENTS.length).toBeGreaterThan(2);
        for (const a of WHOLE_ARRANGEMENTS) expect(a.h).toBeLessThan(STEP_ARRANGEMENT.h);
    });
});
