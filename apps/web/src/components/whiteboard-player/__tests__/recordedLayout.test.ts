import { describe, expect, it } from 'vitest';
import { layoutSession } from '../layout';
import { check } from './promises';
import { RECORDED } from './recorded';

/** The layout of a whole session, as the final picture and a session told from the start have it, on sessions the AI really wrote. */
describe('the layout of the sessions the explaining writer wrote', () => {
    it.each(RECORDED.map((r) => [r.id, r] as const))('%s: with care, no overlap, no arrow through a thing or a label, no label on a thing', (_id, rec) => {
        check(layoutSession(rec.session, { careful: true }));
    });

    it.each(RECORDED.map((r) => [r.id, r] as const))('%s: at the widths the player tries, a clean layout keeps the promises', (_id, rec) => {
        for (const rowWidth of [520, 720, 920, 1120, 1320]) {
            const layout = layoutSession(rec.session, { careful: true, rowWidth });
            // at a few widths a label finds no clear place; the player does not pick those
            if (!layout.issues.length) check(layout);
        }
    });

    it('needs the care: two arrows between the same two things, each with a label, run through each other without it', () => {
        const e02 = RECORDED.find((r) => r.id === 'e02')!;
        expect(layoutSession(e02.session).issues.join()).toMatch(/no room for the label/);
        expect(layoutSession(e02.session, { careful: true }).issues).toEqual([]);
    });

    it('points a name used by a comparison, a search or a picture at the thing that had it first', () => {
        const e01 = RECORDED.find((r) => r.id === 'e01')!;
        const layout = layoutSession(e01.session, { careful: true });
        // “water” and “blood” are placed in the first sentences and compared later: the comparison does not take the names
        expect(layout.refs.water).toBe('water');
        expect(layout.refs.blood).toBe('blood');
        expect(layout.issues).toEqual([]);
    });
});
