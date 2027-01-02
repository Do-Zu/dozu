/* eslint-disable testing-library/render-result-naming-convention -- these render to a string, not with Testing Library */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AskLayer, type AskLayerLabels } from '../AskLayer';
import { NO_ASK, type AskPart, type AskView } from '../askView';

/** The marks on the picture: a word on each, so that colour is never the only sign. The parts that wait for a tap are tiles, not drawn here. */
const labels: AskLayerLabels = {
    marks: { miss: 'Not this one', right: 'You got it', answer: 'The answer' },
    part: (part) => (part.status === 'miss' ? `${part.name}. Not this one.` : part.status === 'right' ? `${part.name}. You got it.` : part.status === 'answer' ? `${part.name}. This is the answer.` : part.name),
};
const rects = { a: { x: 0, y: 0, w: 100, h: 40 }, b: { x: 200, y: 0, w: 100, h: 40 }, c: { x: 0, y: 100, w: 100, h: 40 } };
const part = (id: string, status: AskPart['status'], mark?: AskPart['mark']): AskPart => ({ id, name: id.toUpperCase(), status, mark });
const view = (parts: AskPart[], over: Partial<AskView> = {}): AskView => ({ ...NO_ASK, active: true, tappable: true, parts, ...over });
const html = (v: AskView, zoom = 1, visible?: { x: number; y: number; w: number; h: number }) => renderToStaticMarkup(createElement(AskLayer, { view: v, rects, zoom, labels, visible }));

describe('the marks on the parts', () => {
    it('draw nothing when no question is in play', () => {
        expect(html(NO_ASK)).toBe('');
    });

    it('draw nothing for the parts that wait for a tap (they are tiles), or were tried before', () => {
        const out = html(view([part('a', 'open'), part('b', 'tried'), part('c', 'open')]));
        expect(out).not.toContain('<button');
        expect(out).not.toContain('data-part');
    });

    it('put the outline where the part is on the board', () => {
        const out = html(view([part('b', 'miss', 'miss')]));
        expect(out).toMatch(/left:\s*195px/);
        expect(out).toMatch(/top:\s*-5px/);
    });

    it('draw the mark when the part is in view, and none when it is mostly out of view, but still say it in words', () => {
        const wrong = view([part('b', 'miss', 'miss')]);
        expect(html(wrong, 1, { x: 0, y: -100, w: 400, h: 300 })).toContain('data-mark="miss"');
        // the view ends at x = 220: 20 of the 100 px of the part are in it
        const out = html(wrong, 1, { x: -300, y: -100, w: 520, h: 300 });
        expect(out).not.toContain('data-mark');
        expect(out).toContain('B. Not this one.');
    });

    it('a part that is tapped wrongly says so in words, and is no button', () => {
        const out = html(view([part('a', 'miss', 'miss'), part('b', 'locked')], { tappable: false }));
        expect(out).toContain('Not this one');
        expect(out).toContain('A. Not this one.');
        expect(out).not.toContain('<button');
    });

    it('the answer says "You got it" when it was tapped and "The answer" when it was shown', () => {
        expect(html(view([part('b', 'right', 'right')], { done: true }))).toContain('You got it');
        const shown = html(view([part('b', 'answer', 'answer'), part('a', 'miss', 'miss')], { done: true }));
        expect(shown).toContain('The answer');
        expect(shown).toContain('Not this one');
    });

    it('a part that is locked is not drawn', () => {
        expect(html(view([part('a', 'locked'), part('b', 'miss', 'miss')]))).not.toContain('data-part="a"');
    });

    it('keep the size they have on the screen whatever the zoom', () => {
        expect(html(view([part('a', 'miss', 'miss')]), 0.25)).toContain('scale(4)');
        expect(html(view([part('a', 'miss', 'miss')]), 2)).toContain('scale(0.5)');
    });

    it('skip a part the layout does not know', () => {
        expect(html(view([part('zzz', 'miss', 'miss'), part('a', 'miss', 'miss')])).match(/data-part=/g)).toHaveLength(1);
    });
});
