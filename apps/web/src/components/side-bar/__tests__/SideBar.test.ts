import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { SidebarProvider } from '@/components/ui/sidebar';

import en from '../../../../messages/en/sidebar.json';
import { AppSidebar } from '../SideBar';

vi.mock('next-intl', () => ({ useTranslations: () => (key: keyof typeof en.sidebar) => en.sidebar[key] }));
vi.mock('next/navigation', () => ({ usePathname: () => '/en/setting/providers' }));
vi.mock('@/contexts/auth/AuthContext', () => ({ useAuth: () => ({ hasRole: (role: string) => role === 'user' }) }));
vi.mock('@/components/permission/AuthGuard', () => ({ AuthGuard: () => null }));
vi.mock('@/app/[locale]/home/components/package/TreeView', () => ({ default: () => null }));
vi.mock('@/components/toolbar/UserMenu', () => ({ UserMenu: () => null }));
vi.mock('@/components/feedback/FeedbackDialog', () => ({ FeedbackDialog: () => null }));

describe('the sidebar', () => {
    let view = '';

    beforeAll(() => {
        // React's server renderer, not Testing Library's render: nothing is mounted that would need cleaning up
        // eslint-disable-next-line testing-library/no-render-in-lifecycle
        view = renderToStaticMarkup(createElement(SidebarProvider, null, createElement(AppSidebar)));
    });

    it('lists the destinations from top to bottom, without Library', () => {
        const positions = ['Home', 'Progress', 'Calendar', 'Packages', 'Feedback', 'Settings'].map((label) =>
            view.indexOf(`>${label}<`),
        );

        expect(positions).not.toContain(-1);
        expect(positions).toEqual([...positions].sort((a, b) => a - b));
        expect(view).not.toContain('Library');
    });

    it('is the main navigation, with no group headings or footer note', () => {
        expect(view).toMatch(/<nav[^>]*aria-label="Main"/);
        expect(view).not.toContain('>Navigation<');
        expect(view).not.toContain('>Tools<');
        expect(view).not.toContain('©');
    });

    it('marks Settings as the current page on any settings page', () => {
        expect(view.match(/aria-current="page"/g)).toHaveLength(1);
        expect(view).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/setting\/schedule-setup"/);
    });
});
