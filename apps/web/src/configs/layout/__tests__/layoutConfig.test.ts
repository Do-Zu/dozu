import { describe, expect, it } from 'vitest';

import { getLayoutSettings } from '../layoutConfig';

describe('which parts of the app shell a page gets', () => {
    it('gives a topic page the sidebar and no footer', () => {
        expect(getLayoutSettings('/en/topics/42')).toEqual({
            isDisplayFooter: false,
            isDisplaySidebar: true,
            isDisplaySidebarInset: true,
        });
    });

    it('gives a settings page the sidebar', () => {
        expect(getLayoutSettings('/vi/setting/providers')).toEqual({
            isDisplayFooter: true,
            isDisplaySidebar: true,
            isDisplaySidebarInset: true,
        });
    });

    it('gives the welcome page neither', () => {
        expect(getLayoutSettings('/en/welcome')).toEqual({
            isDisplayFooter: false,
            isDisplaySidebar: false,
            isDisplaySidebarInset: true,
        });
    });
});
