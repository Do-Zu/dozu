/* eslint-disable testing-library/render-result-naming-convention -- these render to a string, not with Testing Library */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AskTiles, type AskTilesLabels } from '../AskTiles';
import { NO_ASK, type AskPart, type AskView } from '../askView';

/** The parts as large tiles while a question waits: one group with the question as its name, a real button for each part. */
const labels: AskTilesLabels = {
    group: 'Question: Which one? Choose the part.',
    part: (part) => (part.status === 'tried' ? `${part.name}. Tried already, not this one.` : part.name),
};
const part = (id: string, status: AskPart['status'], name = id.toUpperCase()): AskPart => ({ id, name, status });
const view = (parts: AskPart[]): AskView => ({ ...NO_ASK, active: true, tappable: true, turn: true, parts });
const html = (v: AskView, over: { width?: number; height?: number } = {}) =>
    renderToStaticMarkup(createElement(AskTiles, { view: v, width: over.width ?? 596, height: over.height ?? 330, from: {}, labels, onTap: () => undefined, reduced: false }));
const ABC = [part('a', 'open'), part('b', 'open'), part('c', 'open')];

describe('the tiles', () => {
    it('draw nothing when no question is in play or the parts are not waiting for a tap', () => {
        expect(html(NO_ASK)).toBe('');
        expect(html({ ...view(ABC), turn: false })).toBe('');
    });

    it('are one group named with the question, and a button for each part with its name', () => {
        const out = html(view(ABC));
        expect(out).toContain('role="group"');
        expect(out).toContain('aria-label="Question: Which one? Choose the part."');
        expect(out.match(/<button/g)).toHaveLength(3);
        for (const name of ['A', 'B', 'C']) expect(out).toContain(`aria-label="${name}"`);
    });

    it('stand in the order of the parts, in columns that follow the width of the board', () => {
        const wide = html(view(ABC), { width: 596 });
        expect(wide.indexOf('data-part="a"')).toBeLessThan(wide.indexOf('data-part="b"'));
        expect(wide.indexOf('data-part="b"')).toBeLessThan(wide.indexOf('data-part="c"'));
        const many = [...ABC, part('d', 'open'), part('e', 'open'), part('f', 'open'), part('g', 'open')];
        expect(html(view(many), { width: 596 })).toContain('repeat(4,');
        expect(html(view(many), { width: 426 })).toContain('repeat(3,');
        expect(html(view(many), { width: 334 })).toContain('repeat(2,');
    });

    it('show the whole name, wrapped: nothing in them is cut or hidden', () => {
        const out = html(view([part('a', 'open', 'ánh sáng đi nhanh hơn trong lớp nóng, rất dài'), part('b', 'open'), part('c', 'open')]));
        expect(out).toContain('ánh sáng đi nhanh hơn trong lớp nóng, rất dài');
        expect(out).not.toMatch(/truncate|line-clamp|text-ellipsis|overflow-hidden/);
        expect(out).toMatch(/break-words|\[overflow-wrap:anywhere\]/);
    });

    it('have a name of 16 px, and of 15 px where they are low', () => {
        expect(html(view(ABC), { width: 596, height: 330 })).toContain('font-size:16px');
        const ten = Array.from({ length: 10 }, (_, i) => part(`p${i}`, 'open'));
        expect(html(view(ten), { width: 426, height: 306 })).toContain('font-size:15px');
    });

    it('are at least 56 px high, and the grid scrolls inside the board when the rows do not fit', () => {
        const ten = Array.from({ length: 10 }, (_, i) => part(`p${i}`, 'open'));
        const out = html(view(ten), { width: 334, height: 200 });
        expect(out).toContain('minmax(56px');
        expect(out).toContain('overflow-y-auto');
    });

    it('mark the part that was tried with a cross, say so to a screen reader, and cannot be tapped', () => {
        const out = html(view([part('a', 'tried'), part('b', 'open'), part('c', 'open')]));
        const tried = out.slice(out.indexOf('data-part="a"') - 200, out.indexOf('data-part="b"'));
        expect(tried).toContain('aria-disabled="true"');
        expect(tried).toContain('aria-label="A. Tried already, not this one."');
        expect(tried).toContain('data-status="tried"');
        expect(tried).toContain('lucide-x');
        // the others are not disabled
        expect(out.match(/aria-disabled/g)).toHaveLength(1);
    });
});
