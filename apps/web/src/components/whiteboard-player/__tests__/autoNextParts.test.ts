import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HoldLine, NextFill, SecondsLeft } from '../AutoNextParts';

/** What shows the countdown: a fill on the button, or (less motion) the seconds as text; never announced by itself. */
describe('what shows that a step goes on by itself', () => {
    it('the fill is decoration: hidden from a screen reader, and starts empty', () => {
        const view = renderToStaticMarkup(createElement(NextFill, { run: 1 }));
        expect(view).toContain('aria-hidden="true"');
        expect(view).toContain('scaleX(0)');
        expect(view).toContain('data-testid="player-next-fill"');
    });

    it('the seconds are text beside the button, not announced', () => {
        const view = renderToStaticMarkup(createElement(SecondsLeft, { text: 'Going on in 4 s' }));
        expect(view).toContain('Going on in 4 s');
        expect(view).toContain('aria-hidden="true"');
    });

    it('the line of the wait has its words, no spinner, and takes no pointer', () => {
        const view = renderToStaticMarkup(createElement(HoldLine, { text: 'Seeing if there is a question for this step…' }));
        expect(view).toContain('Seeing if there is a question for this step…');
        expect(view).not.toContain('<svg');
        expect(view).not.toContain('role=');
        expect(view).toContain('pointer-events-none');
    });
});
