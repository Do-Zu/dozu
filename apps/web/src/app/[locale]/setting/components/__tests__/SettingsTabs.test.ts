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
    it('lead to Profile, Schedule and AI Providers', () => {
        expect(tabsAt('/en/setting/providers').labels).toEqual(['Profile', 'Schedule', 'AI Providers']);
    });

    it('add Voice input only with the whiteboard turned on', () => {
        vi.stubEnv('NEXT_PUBLIC_DOZU_LESSON_WHITEBOARD', '1');
        expect(tabsAt('/en/setting/voice-input').labels).toEqual(['Profile', 'Schedule', 'AI Providers', 'Voice input']);
        expect(tabsAt('/en/setting/voice-input').current).toEqual(['Voice input']);
        vi.unstubAllEnvs();
    });

    it('mark the page the Learner is on', () => {
        expect(tabsAt('/en/setting/providers').current).toEqual(['AI Providers']);
        expect(tabsAt('/vi/setting/profile').current).toEqual(['Profile']);
    });
});
