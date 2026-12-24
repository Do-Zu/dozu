import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import PlanUsageLine from '@/components/ai/PlanUsageLine';
import { findPreset } from '@/constants/providerPresets';
import type { ConnectionView } from '@/types/ai/providerConnection';
import { findUnseenPlanNotice, markPlanNoticeSeen } from '@/utils/ai/planNotice';

import en from '../../../../../../../messages/en/providers.json';
import vn from '../../../../../../../messages/vi/providers.json';
import InUseCard from '../InUseCard';
import { PlanNoticeContent } from '../PlanNoticeDialog';

vi.mock('next-intl', async (importOriginal) => {
    const { createTranslator } = await importOriginal<typeof import('next-intl')>();
    return {
        useTranslations: (namespace: 'providers') => createTranslator({ locale: 'en', messages: en, namespace }),
    };
});
// the dialog parts need an open dialog around them; only their text matters here
vi.mock('@/components/ui/dialog', () => {
    const plain = ({ children }: { children?: ReactNode }) => createElement('div', null, children);
    return { Dialog: plain, DialogContent: plain, DialogDescription: plain, DialogTitle: plain };
});

const connection = (changes: Partial<ConnectionView> = {}): ConnectionView => ({
    id: 'c1',
    kind: 'chatgpt',
    label: 'ChatGPT',
    baseUrl: null,
    authType: 'oauth',
    keyHint: null,
    status: 'ok',
    isDefault: true,
    selectedModel: 'gpt-5',
    ...changes,
});

const stubStorage = () => {
    const saved = new Map<string, string>();
    vi.stubGlobal('window', {
        localStorage: {
            getItem: (key: string) => saved.get(key) ?? null,
            setItem: (key: string, value: string) => void saved.set(key, value),
        },
    });
};

const cardOf = (shown: ConnectionView) =>
    renderToStaticMarkup(
        createElement(InUseCard, {
            connection: shown,
            modelsState: { models: [{ id: 'gpt-5' }] },
            onSelectModel: vi.fn(),
            onManage: vi.fn(),
            onReplaceKey: vi.fn(),
        }),
    );

afterEach(() => vi.unstubAllGlobals());

describe('the plan notice', () => {
    it('is owed for a signed in plan until it has been seen', () => {
        stubStorage();
        expect(findUnseenPlanNotice([connection()])?.kind).toBe('chatgpt');

        markPlanNoticeSeen('chatgpt');

        expect(findUnseenPlanNotice([connection()])).toBeNull();
    });

    it('is not owed for another Provider, or a sign-in that is gone', () => {
        stubStorage();

        expect(findUnseenPlanNotice([connection({ kind: 'copilot' })])).toBeNull();
        expect(findUnseenPlanNotice([connection({ status: 'secret_missing' })])).toBeNull();
    });

    it('says the plan is used, with where to manage it', () => {
        const view = renderToStaticMarkup(
            createElement(PlanNoticeContent, { preset: findPreset('chatgpt')!, onDone: vi.fn() }),
        );

        expect(view).toContain('using your ChatGPT plan');
        expect(view).toContain('href="https://chatgpt.com/settings/usage"');
        expect(view).toContain('Got it');
    });

    it('has its texts in every language', () => {
        for (const { providers } of [en, vn]) {
            const { noticeTitle, noticeBody, planLabel } = providers.presets.chatgpt;
            for (const value of [noticeTitle, noticeBody, planLabel, providers.add.gotIt]) {
                expect(value).toEqual(expect.any(String));
            }
        }
    });
});

describe('the plan label', () => {
    it('is on the In use card of a signed in plan only', () => {
        expect(cardOf(connection())).toContain('Using ChatGPT plan');
        expect(cardOf(connection({ status: 'secret_missing' }))).not.toContain('Using ChatGPT plan');
        expect(cardOf(connection({ kind: 'copilot' }))).not.toContain('Using ChatGPT plan');
    });

    it('is nothing for a Provider without a plan', () => {
        expect(renderToStaticMarkup(createElement(PlanUsageLine, { kind: 'openai', layout: 'spread' }))).toBe('');
    });
});
