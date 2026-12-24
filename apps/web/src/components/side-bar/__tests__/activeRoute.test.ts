import { describe, expect, it } from 'vitest';

import { isActiveRoute } from '../activeRoute';

describe('the current page in the sidebar', () => {
    it('is recognised behind either locale prefix', () => {
        expect(isActiveRoute('/en/home', '/home')).toBe(true);
        expect(isActiveRoute('/vi/progress', '/progress')).toBe(true);
        expect(isActiveRoute('/en/schedule', '/progress')).toBe(false);
    });

    it('is recognised without a locale prefix', () => {
        expect(isActiveRoute('/home', '/home')).toBe(true);
    });

    it('covers the pages nested under it', () => {
        expect(isActiveRoute('/vi/progress/weekly/1', '/progress')).toBe(true);
    });

    it('does not cover a page that only starts with the same letters', () => {
        expect(isActiveRoute('/en/homework', '/home')).toBe(false);
    });

    it('covers every settings page for Settings', () => {
        expect(isActiveRoute('/en/setting/providers', '/setting')).toBe(true);
        expect(isActiveRoute('/vi/setting/profile/edit', '/setting')).toBe(true);
        expect(isActiveRoute('/en/settings-help', '/setting')).toBe(false);
    });

    it('is nothing while the path is unknown', () => {
        expect(isActiveRoute(null, '/home')).toBe(false);
    });
});
