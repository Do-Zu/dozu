import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const section = (name: string) => ({ default: () => createElement('section', null, name) });

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock('@/app/loading', () => section('loading'));
vi.mock('@/components/common/BackgroundGradient', () => ({ BackgroundGradient: () => null }));
vi.mock('@/app/[locale]/topics/components/ui/PersonalTopicLibrary', () => section('learner-library'));
vi.mock('@/app/[locale]/home/components/actions/Actions', () => section('import-actions'));
vi.mock('@/app/[locale]/home/components/CurrentProcessLearning', () => section('current-learning'));
vi.mock('@/app/[locale]/home/components/HeroSection', () => section('hero'));
vi.mock('@/app/[locale]/home/components/Title', () => section('title'));
vi.mock('@/services/learner/learner.service', () => ({ getLearner: () => new Promise(() => {}) }));

describe('the Desktop App home', () => {
    let html = '';

    beforeAll(async () => {
        vi.stubEnv('NEXT_PUBLIC_DOZU_TARGET', 'desktop');
        const { AuthProvider } = await import('@/contexts/auth/AuthContext');
        const { default: Home } = await import('../page');
        // React's server renderer, not Testing Library's render: nothing is mounted that would need cleaning up
        // eslint-disable-next-line testing-library/no-render-in-lifecycle
        html = renderToStaticMarkup(createElement(AuthProvider, null, createElement(Home)));
    });

    it("shows the Learner's library and import actions, with no stored sign-in", () => {
        expect(html).toContain('learner-library');
        expect(html).toContain('import-actions');
        expect(html).toContain('current-learning');
    });
});
