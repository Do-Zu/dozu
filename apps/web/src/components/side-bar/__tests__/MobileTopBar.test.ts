import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { SidebarProvider } from '@/components/ui/sidebar';

import en from '../../../../messages/en/sidebar.json';
import { MobileTopBar } from '../MobileTopBar';

vi.mock('next-intl', () => ({ useTranslations: () => (key: keyof typeof en.sidebar) => en.sidebar[key] }));

describe('the top bar of a narrow window', () => {
    it('has a labelled button that opens the menu', () => {
        const view = renderToStaticMarkup(createElement(SidebarProvider, null, createElement(MobileTopBar)));

        expect(view).toMatch(/<button[^>]*aria-label="Menu"/);
        expect(view).toContain('Dozu');
    });
});
