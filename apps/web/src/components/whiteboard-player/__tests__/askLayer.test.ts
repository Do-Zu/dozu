/* eslint-disable testing-library/render-result-naming-convention -- these render to a string, not with Testing Library */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AskLayer, type AskLayerLabels } from '../AskLayer';
import { NO_ASK, type AskPart, type AskView } from '../askView';

/** What the parts look like and say: buttons while they wait, a word on a mark so that colour is never the only sign. */
const labels: AskLayerLabels = {
    group: 'Question: Which one? Choose the part.',
    marks: { miss: 'Not this one', right: 'You got it', answer: 'The answer' },
    part: (part) => (part.status === 'miss' ? `${part.name}. Not this one.` : part.status === 'right' ? `${part.name}. You got it.` : part.status === 'answer' ? `${part.name}. This is the answer.` : part.name),
};
const rects = { a: { x: 0, y: 0, w: 100, h: 40 }, b: { x: 200, y: 0, w: 100, h: 40 }, c: { x: 0, y: 100, w: 100, h: 40 } };
const part = (id: string, status: AskPart['status'], mark?: AskPart['mark']): AskPart => ({ id, name: id.toUpperCase(), status, mark });
const view = (parts: AskPart[], over: Partial<AskView> = {}): AskView => ({ ...NO_ASK, active: true, tappable: true, parts, ...over });
const html = (v: AskView, zoom = 1) => renderToStaticMarkup(createElement(AskLayer, { view: v, rects, zoom, labels, onTap: () => undefined, reduced: false }));

describe('the parts that can be tapped', () => {
    it('draw nothing when no question is in play', () => {
        expect(html(NO_ASK)).toBe('');
    });

    it('are one group named with the question, and each part that waits is a button with its name', () => {
        const out = html(view([part('a', 'open'), part('b', 'open'), part('c', 'open')]));
        expect(out).toContain('role="group"');
        expect(out).toContain('aria-label="Question: Which one? Choose the part."');
        expect(out.match(/<button/g)).toHaveLength(3);
        for (const name of ['A', 'B', 'C']) expect(out).toContain(`aria-label="${name}"`);
    });

    it('put the button where the part is on the board', () => {
        const out = html(view([part('b', 'open')]));
        expect(out).toMatch(/left:\s*195px/);
        expect(out).toMatch(/top:\s*-5px/);
        expect(out).toContain('pointer-events-auto');
        expect(out).toContain('nodrag');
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
        expect(html(view([part('a', 'locked'), part('b', 'open')]))).not.toContain('data-part="a"');
    });

    it('keep the size they have on the screen whatever the zoom', () => {
        expect(html(view([part('a', 'miss', 'miss')]), 0.25)).toContain('scale(4)');
        expect(html(view([part('a', 'miss', 'miss')]), 2)).toContain('scale(0.5)');
    });

    it('skip a part the layout does not know', () => {
        expect(html(view([part('zzz', 'open'), part('a', 'open')])).match(/<button/g)).toHaveLength(1);
    });
});
