import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { Sidebar, SidebarProvider } from '@/components/ui/sidebar';

import messages from '../../../../messages/vi/sidebar.json';

vi.mock('next-intl', async (importOriginal) => {
    const { createTranslator } = await importOriginal<typeof import('next-intl')>();
    return { useTranslations: (namespace: 'sidebar') => createTranslator({ locale: 'vi', messages, namespace }) };
});
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => true }));
// The real sheet renders into a portal, which the server renderer leaves empty.
vi.mock('@/components/ui/sheet', () => {
    const Inline = ({ children }: { children?: ReactNode }) => createElement('div', null, children);
    return { Sheet: Inline, SheetContent: Inline, SheetDescription: Inline, SheetHeader: Inline, SheetTitle: Inline };
});

describe('the sidebar as a sheet on a narrow window', () => {
    it('names and describes itself to a screen reader in the language of the page', () => {
        const view = renderToStaticMarkup(createElement(SidebarProvider, null, createElement(Sidebar)));

        expect(view).toContain('>Thanh bên<');
        expect(view).toContain('>Điều hướng của ứng dụng.<');
        expect(view).not.toContain('Displays the mobile sidebar.');
    });
});
