import { describe, expect, it } from 'vitest';

import en from '../../../../messages/en/sidebar.json';
import vi from '../../../../messages/vi/sidebar.json';

describe('the sidebar strings', () => {
    it('exist in English and Vietnamese under the same keys', () => {
        expect(Object.keys(vi.sidebar).sort()).toEqual(Object.keys(en.sidebar).sort());
    });

    it('name every sidebar destination', () => {
        for (const key of ['home', 'progress', 'calendar', 'feedback', 'settings', 'admin', 'packages'] as const) {
            expect(en.sidebar[key]).toBeTruthy();
            expect(vi.sidebar[key]).toBeTruthy();
        }
    });
});
