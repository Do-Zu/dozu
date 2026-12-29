import { createElement, type FC } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import FollowArea from '../FollowArea';

const show = (empty: boolean) =>
    renderToStaticMarkup(createElement(
            // the area takes its children as arguments here, as a page's markup does
            FollowArea as unknown as FC<Record<string, unknown>>,
            { label: 'Feedback and questions', feedback: '0', askingId: null, empty },
            createElement('p', null, 'Hello'),
        ));

describe('the area where feedback, questions and answers scroll', () => {
    it('is a named region that the keyboard can reach and scroll', () => {
        const view = show(false);

        expect(view).toContain('role="region"');
        expect(view).toContain('aria-label="Feedback and questions"');
        expect(view).toContain('tabindex="0"');
        expect(view).toContain('overflow-y-auto');
        expect(view).toContain('Hello');
    });

    it('takes no room while there is nothing in it', () => {
        const view = show(true);

        expect(view).toContain('class="hidden"');
    });
});
