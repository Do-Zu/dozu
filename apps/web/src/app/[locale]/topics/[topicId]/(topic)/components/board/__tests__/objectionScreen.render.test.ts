import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import enBoard from '../../../../../../../../../messages/en/lessonBoard.json';
import ObjectionScreen from '../ObjectionScreen';

const setup = vi.hoisted(() => ({ state: null as unknown }));

vi.mock('next-intl', async (importOriginal) => {
    const { createTranslator } = await importOriginal<typeof import('next-intl')>();
    return {
        useLocale: () => 'en',
        useTranslations: (namespace: string) => createTranslator({ locale: 'en', messages: enBoard, namespace: namespace as never }),
    };
});
vi.mock('../../../context/LessonBoardContext', () => ({
    useLessonBoard: () => ({ state: setup.state, store: { stopAnswer: vi.fn() } }),
}));
vi.mock('../../../context/TopicWorkspaceContext', () => ({
    useTopicWorkspace: () => ({ seekToPaused: vi.fn(), setPageNumber: vi.fn() }),
}));
vi.mock('../../chat/ChatMarkdown', () => ({
    default: ({ text }: { text: string }) => createElement('span', null, text),
}));

const show = (asking: unknown) => {
    setup.state = {
        board: { passage: { kind: 'video', start: 0, end: 1 } },
        asking,
        objectionDraft: '',
        objectionBusy: false,
        objectionResult: null,
        objectionError: null,
    };
    return renderToStaticMarkup(createElement(ObjectionScreen));
};

describe('"I disagree" while an answer is being written', () => {
    it('says so and offers Stop, because the question box that held it is not on screen', () => {
        const html = show({ id: 'x', question: 'why?', partId: null, text: 'The Dri', lit: [], offersAnswer: false, sentAt: 1 });

        expect(html).toContain('still writing the answer to your question');
        expect(html.match(/>Stop</g)?.length).toBe(1);
    });

    it('has neither when no answer is coming', () => {
        const html = show(null);

        expect(html).not.toContain('still writing');
        expect(html).not.toContain('>Stop<');
    });
});
