import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GetVoiceButton } from '../ReadingParts';

/** "Get a voice" is its icon only where its words would push the buttons beside it to a second row, with its name for a screen reader and a tooltip. */
const html = (iconOnly: boolean, downloading = false) => renderToStaticMarkup(createElement(GetVoiceButton, { label: 'Get a voice', percent: 40, downloading, onClick: () => undefined, iconOnly }));

describe('the button that gets a voice', () => {
    it('shows its words by default, with no label of its own', () => {
        const view = html(false);
        expect(view).toContain('<span>Get a voice</span>');
        expect(view).not.toContain('aria-label');
    });

    it('is the icon only when asked, and still has its name as label and tooltip', () => {
        const view = html(true);
        expect(view).not.toContain('<span>');
        expect(view).toContain('aria-label="Get a voice"');
        expect(view).toContain('title="Get a voice"');
    });

    it('keeps the ring of the download when it is the icon only', () => {
        expect(html(true, true)).toContain('<svg');
    });
});
