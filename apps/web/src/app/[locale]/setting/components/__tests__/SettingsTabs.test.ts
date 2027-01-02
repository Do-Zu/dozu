import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import SettingsTabs from '../SettingsTabs';

const page = vi.hoisted(() => ({ pathname: '' }));
vi.mock('next/navigation', () => ({ usePathname: () => page.pathname }));
vi.mock('next-intl', async () => {
    const settings = (await import('../../../../../../messages/en/settings.json')).default;
    const providers = (await import('../../../../../../messages/en/providers.json')).default;
    const messages = { ...settings, ...providers } as unknown as Record<string, Record<string, string>>;
    return { useTranslations: (namespace: string) => (key: string) => messages[namespace][key] };
});

/** The labels of the tabs, and the ones marked as the current page. */
const tabsAt = (pathname: string) => {
    page.pathname = pathname;
    const view = renderToStaticMarkup(createElement(SettingsTabs));
    const links = Array.from(view.matchAll(/<a([^>]*)>([^<]*)<\/a>/g));
    return {
        labels: links.map(([, , label]) => label),
        current: links.filter(([, attributes]) => attributes.includes('aria-current="page"')).map(([, , l]) => l),
    };
};

describe('the Settings tabs', () => {
    it('lead to Profile, Schedule, AI Providers and Voice input', () => {
        expect(tabsAt('/en/setting/providers').labels).toEqual(['Profile', 'Schedule', 'AI Providers', 'Voice input']);
        expect(tabsAt('/en/setting/voice-input').current).toEqual(['Voice input']);
    });

    it('keep each tab on one line and let the row scroll sideways when it does not fit', () => {
        page.pathname = '/vi/setting/profile';
        const view = renderToStaticMarkup(createElement(SettingsTabs));
        expect(view).toMatch(/<nav[^>]*class="[^"]*overflow-x-auto/);
        const links = Array.from(view.matchAll(/<a[^>]*class="([^"]*)"/g));
        expect(links).toHaveLength(4);
        links.forEach(([, classes]) => {
            expect(classes).toContain('shrink-0');
            expect(classes).toContain('whitespace-nowrap');
        });
    });

    it('mark the page the Learner is on', () => {
        expect(tabsAt('/en/setting/providers').current).toEqual(['AI Providers']);
        expect(tabsAt('/vi/setting/profile').current).toEqual(['Profile']);
    });
});
