import { describe, expect, it } from 'vitest';
import { arrivingRowWidth, layoutArriving } from '../arrivingLayout';
import type { SceneLayout } from '../layout';
import type { Session } from '../types';
import { check } from './promises';
import { RECORDED } from './recorded';

/** The first `n` steps of a session, as it is when only that much has arrived. */
const prefix = (session: Session, n: number): Session => ({ title: session.title, steps: session.steps.slice(0, n) });

/** The sentences before step `n`, which are the sentences the first `n` steps have. */
const sentencesIn = (session: Session, n: number): number => session.steps.slice(0, n).reduce((sum, st) => sum + st.sentences.length, 0);

describe('a session that arrives step by step, on every recorded session', () => {
    it('has recorded sessions in both languages, and some cut short', () => {
        expect(RECORDED.length).toBeGreaterThanOrEqual(15);
        expect(new Set(RECORDED.map((r) => r.lang))).toEqual(new Set(['en', 'vi']));
        expect(RECORDED.some((r) => !r.complete)).toBe(true);
    });

    for (const rec of RECORDED) {
        describe(`${rec.id} (${rec.lang}, ${rec.session.steps.length} of ${rec.planned} steps)`, () => {
            it('puts what the first steps put on the board in the same place with and without the later steps: nothing moves when a step arrives', () => {
                const full = layoutArriving(rec.session);
                for (let n = 1; n < rec.session.steps.length; n++) {
                    const early = layoutArriving(prefix(rec.session, n));
                    // every thing the first n steps put on the board, exactly where it is in the whole
                    for (const node of early.nodes) expect(full.nodes.find((m) => m.id === node.id), `${node.id} after ${n} steps`).toEqual(node);
                    expect(full.nodes.slice(0, early.nodes.length).map((m) => m.id)).toEqual(early.nodes.map((m) => m.id));
                    // every arrow and label of those steps, as it was drawn
                    for (const edge of early.edges) expect(full.edges.find((m) => m.id === edge.id), `${edge.id} after ${n} steps`).toEqual(edge);
                    expect(full.edges.slice(0, early.edges.length).map((m) => m.id)).toEqual(early.edges.map((m) => m.id));
                    // and what a move may point at
                    for (const [id, target] of Object.entries(early.targets)) expect(full.targets[id], id).toEqual(target);
                    for (const [name, id] of Object.entries(early.refs)) expect(full.refs[name], name).toBe(id);
                    // the board only grows
                    expect(full.bounds.x).toBeLessThanOrEqual(early.bounds.x);
                    expect(full.bounds.y).toBeLessThanOrEqual(early.bounds.y);
                    expect(full.bounds.x + full.bounds.w).toBeGreaterThanOrEqual(early.bounds.x + early.bounds.w);
                    expect(full.bounds.y + full.bounds.h).toBeGreaterThanOrEqual(early.bounds.y + early.bounds.h);
                    // no thing is triggered by a sentence the early session does not have
                    for (const node of early.nodes) expect(node.first.g).toBeLessThan(sentencesIn(rec.session, n));
                }
            });

            it('keeps the promises of the layout after every step: no overlap, no arrow through a thing, no label on a thing', () => {
                for (let n = 1; n <= rec.session.steps.length; n++) {
                    const layout: SceneLayout = layoutArriving(prefix(rec.session, n));
                    check(layout);
                }
            });

            it('is the same when it is laid out again', () => {
                expect(layoutArriving(rec.session)).toEqual(layoutArriving(rec.session));
            });
        });
    }
});

describe('the width of a row for a board', () => {
    it('follows the width of the board, within what the layout is made for, and has a usual width before the board is measured', () => {
        expect(arrivingRowWidth({ w: 0, h: 0 })).toBe(980);
        expect(arrivingRowWidth({ w: 300, h: 400 })).toBe(520);
        expect(arrivingRowWidth({ w: 640, h: 520 })).toBe(560);
        expect(arrivingRowWidth({ w: 1000, h: 620 })).toBe(920);
        expect(arrivingRowWidth({ w: 3000, h: 900 })).toBe(1220);
    });
});
