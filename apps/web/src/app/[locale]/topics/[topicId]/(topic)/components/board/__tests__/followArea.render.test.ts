import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import FollowArea from '../FollowArea';

const show = (empty: boolean) =>
    renderToStaticMarkup(createElement(FollowArea, {
            label: 'Feedback and questions',
            feedback: '0',
            askingId: null,
            empty,
            children: createElement('p', null, 'Hello'),
        }));

describe('the area where feedback, questions and answers scroll', () => {
    it('is a named region that the keyboard can reach and scroll', () => {
        const html = show(false);

        expect(html).toContain('role="region"');
        expect(html).toContain('aria-label="Feedback and questions"');
        expect(html).toContain('tabindex="0"');
        expect(html).toContain('overflow-y-auto');
        expect(html).toContain('Hello');
    });

    it('takes no room while there is nothing in it', () => {
        const html = show(true);

        expect(html).toContain('class="hidden"');
    });
});
