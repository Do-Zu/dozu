import { BadRequest } from '@/core/error';
import { MAX_ITEMS, MAX_STROKE_POINTS, MAX_TEXT, MAX_TOTAL_POINTS, parseBoardPatch } from '../boardPatch';

const partIds = ['driver', 'manager', 'slot'];

const saved = (over: Record<string, unknown> = {}) => ({
    format: 1,
    items: [
        { id: 'a', kind: 'text', color: 'blue', x: 10, y: 20, text: 'where do these run??' },
        { id: 'b', kind: 'ellipse', color: 'amber', x: 0, y: 0, w: 100, h: 50 },
        { id: 'c', kind: 'arrow', color: 'ink', x1: 1, y1: 2, x2: 3, y2: 4 },
        { id: 'd', kind: 'marker', color: 'green', points: [[0, 0], [1, 1], [2, 3]] },
    ],
    moved: { driver: { x: 5, y: 6 } },
    ...over,
});

const refused = (body: unknown) => {
    try {
        parseBoardPatch(body, partIds);
    } catch (error) {
        expect(error).toBeInstanceOf(BadRequest);
        return (error as Error).message;
    }
    throw new Error('expected a refusal');
};

describe('what a PATCH of a board may hold', () => {
    it('keeps a good board as it is', () => {
        expect(parseBoardPatch({ learnerItems: saved(), draft: 'it starts executors' }, partIds)).toEqual({
            learnerItems: saved(),
            draft: 'it starts executors',
        });
    });

    it('may carry only one of the two, and an empty body changes nothing', () => {
        expect(parseBoardPatch({ draft: '' }, partIds)).toEqual({ draft: '' });
        expect(parseBoardPatch({ learnerItems: saved({ items: [], moved: {} }) }, partIds)).toEqual({ learnerItems: { format: 1, items: [], moved: {} } });
        expect(parseBoardPatch({}, partIds)).toEqual({});
    });

    it('drops every key it does not know, so the table holds only what the board writes', () => {
        const dirty = saved({ extra: 1, items: [{ id: 'a', kind: 'text', color: 'ink', x: 1, y: 2, text: 'hi', html: '<b>x</b>', __proto__x: 1 }] });

        expect(parseBoardPatch({ learnerItems: dirty, answer: 'the secret', step: 'result', cardId: 3 }, partIds)).toEqual({
            learnerItems: { format: 1, items: [{ id: 'a', kind: 'text', color: 'ink', x: 1, y: 2, text: 'hi' }], moved: { driver: { x: 5, y: 6 } } },
        });
    });

    it('refuses what is not an object, and a format it does not know', () => {
        for (const body of [null, 'x', 4, [], undefined]) expect(() => parseBoardPatch(body, partIds)).toThrow(BadRequest);
        expect(refused({ learnerItems: saved({ format: 2 }) })).toMatch(/format/);
        expect(refused({ learnerItems: 'x' })).toMatch(/learnerItems/);
    });

    it('refuses an item of a kind it does not know, or without what that kind needs', () => {
        const items = (item: unknown) => ({ learnerItems: saved({ items: [item] }) });
        expect(refused(items({ id: 'a', kind: 'image', color: 'ink' }))).toMatch(/kind/);
        expect(refused(items({ id: 'a', kind: 'text', color: 'ink', x: 1, y: 2 }))).toMatch(/text/);
        expect(refused(items({ id: 'a', kind: 'rect', color: 'ink', x: 1, y: 2, w: 3 }))).toMatch(/h/);
        expect(refused(items({ id: 'a', kind: 'arrow', color: 'ink', x1: 1, y1: 2, x2: 3 }))).toMatch(/y2/);
        expect(refused(items({ id: 'a', kind: 'marker', color: 'ink', points: [[1]] }))).toMatch(/points/);
        expect(refused(items({ id: '', kind: 'text', color: 'ink', x: 1, y: 2, text: '' }))).toMatch(/id/);
        expect(refused(items({ id: 'a', kind: 'text', color: 'red', x: 1, y: 2, text: '' }))).toMatch(/color/);
    });

    it('refuses numbers that are not finite or are absurdly large', () => {
        const at = (x: unknown) => ({ learnerItems: saved({ items: [{ id: 'a', kind: 'text', color: 'ink', x, y: 0, text: '' }] }) });
        for (const x of [NaN, Infinity, '5', null, 1e9]) expect(() => parseBoardPatch(at(x), partIds)).toThrow(BadRequest);
        expect(() => parseBoardPatch({ learnerItems: saved({ moved: { driver: { x: Infinity, y: 0 } } }) }, partIds)).toThrow(BadRequest);
    });

    it('refuses two items with one id', () => {
        const twice = saved({ items: [{ id: 'a', kind: 'text', color: 'ink', x: 0, y: 0, text: '' }, { id: 'a', kind: 'text', color: 'ink', x: 0, y: 0, text: '' }] });
        expect(refused({ learnerItems: twice })).toMatch(/same id/);
    });

    it('refuses a part that is not on the board', () => {
        expect(refused({ learnerItems: saved({ moved: { nowhere: { x: 1, y: 1 } } }) })).toMatch(/nowhere/);
    });

    it('refuses more than 200 items, a text over 500 characters, and drawings past the limits', () => {
        const many = Array.from({ length: MAX_ITEMS + 1 }, (_, i) => ({ id: `i${i}`, kind: 'text', color: 'ink', x: 0, y: 0, text: '' }));
        expect(refused({ learnerItems: saved({ items: many }) })).toMatch(/200/);

        const text = (n: number) => ({ learnerItems: saved({ items: [{ id: 'a', kind: 'text', color: 'ink', x: 0, y: 0, text: 'é'.repeat(n) }] }) });
        expect(() => parseBoardPatch(text(MAX_TEXT), partIds)).not.toThrow();
        expect(refused(text(MAX_TEXT + 1))).toMatch(/500/);

        const stroke = (n: number) => ({ id: 's', kind: 'marker', color: 'ink', points: Array.from({ length: n }, (_, i) => [i, i]) });
        expect(() => parseBoardPatch({ learnerItems: saved({ items: [stroke(MAX_STROKE_POINTS)] }) }, partIds)).not.toThrow();
        expect(refused({ learnerItems: saved({ items: [stroke(MAX_STROKE_POINTS + 1)] }) })).toMatch(/points/);

        const strokes = Array.from({ length: Math.ceil(MAX_TOTAL_POINTS / MAX_STROKE_POINTS) + 1 }, (_, i) => ({ ...stroke(MAX_STROKE_POINTS), id: `s${i}` }));
        expect(refused({ learnerItems: saved({ items: strokes }) })).toMatch(/points/);
    });

    it('cuts nothing silently: a draft over 4000 characters is refused, and it must be text', () => {
        expect(() => parseBoardPatch({ draft: 'a'.repeat(4000) }, partIds)).not.toThrow();
        expect(refused({ draft: 'a'.repeat(4001) })).toMatch(/draft/);
        expect(refused({ draft: 5 })).toMatch(/draft/);
    });
});
