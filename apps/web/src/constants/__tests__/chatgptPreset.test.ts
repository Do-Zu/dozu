import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import PlanNotice from '@/app/[locale]/setting/providers/components/PlanNotice';
import { findPreset } from '../providerPresets';

// the dialog parts need an open dialog around them; only their text matters here
vi.mock('@/components/ui/dialog', () => {
    const plain = ({ children }: { children?: React.ReactNode }) => createElement('div', null, children);
    return { DialogDescription: plain, DialogFooter: plain, DialogHeader: plain, DialogTitle: plain };
});
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));

const root = path.resolve(__dirname, '../../../..');
const preset = findPreset('chatgpt')!;

describe('the ChatGPT preset', () => {
    it('signs in, and links the usage page the Local Service names in its errors', () => {
        expect(preset.authMode).toBe('sign-in');
        const definition = fs.readFileSync(path.join(root, 'api/src/ai/providers/chatgpt.ts'), 'utf8');
        expect(definition).toContain(`'${preset.manageUsageUrl}'`);
    });

    it('has its plan notice in every language', () => {
        for (const locale of ['en', 'vi']) {
            const file = path.join(root, 'web/messages', locale, 'providers.json');
            const { providers } = JSON.parse(fs.readFileSync(file, 'utf8'));
            const { noticeTitle, noticeBody, planBadge } = providers.presets.chatgpt;
            for (const value of [noticeTitle, noticeBody, planBadge, providers.add.gotIt]) {
                expect(value, locale).toEqual(expect.any(String));
            }
            expect(Object.values(preset.planNotice!)).toEqual([
                'presets.chatgpt.noticeTitle',
                'presets.chatgpt.noticeBody',
                'presets.chatgpt.planBadge',
            ]);
        }
    });

    it('tells the Learner they are using their plan, with where to manage it', () => {
        const html = renderToStaticMarkup(createElement(PlanNotice, { preset, onDone: () => undefined }));

        expect(html).toContain('presets.chatgpt.noticeTitle');
        expect(html).toContain('href="https://chatgpt.com/settings/usage"');
        expect(html).toContain('add.gotIt');
    });
});
