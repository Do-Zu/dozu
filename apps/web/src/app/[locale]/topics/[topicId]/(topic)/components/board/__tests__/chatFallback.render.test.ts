import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ILessonChatState } from '../../../utils/lessonChat.store';
import ChatFallback from '../ChatFallback';

let chat: Partial<ILessonChatState>;
const board = { request: { passage: { kind: 'video', start: 0, end: 20 }, label: '00:00 to 00:20', confusion: '' }, pausedAt: 0, chatReason: 'term' };

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('../../../context/LessonBoardContext', () => ({ useLessonBoard: () => ({ state: board, store: {} }) }));
vi.mock('../../../context/LessonChatContext', () => ({ useLessonChat: () => ({ state: chat, store: {} }) }));
vi.mock('../../../context/TopicWorkspaceContext', () => ({ useTopicWorkspace: () => ({}) }));
vi.mock('../../../hooks/useBackToLesson', () => ({ useBackToLesson: () => ({ label: '00:00', go: () => undefined }) }));
vi.mock('../../chat/ChatMarkdown', () => ({ default: ({ text }: { text: string }) => createElement('p', null, text) }));
vi.mock('../ErrorNotice', () => ({ default: () => createElement('p', null, 'error notice') }));

// effects do not run in a static render: this is the screen before the question of the board has been sent
const show = (state: Partial<ILessonChatState>) => {
    chat = { messages: [], pending: null, ...state };
    return renderToStaticMarkup(createElement(ChatFallback));
};
const other = { question: 'Chat tab question', position: null };

describe('the chat answer in place of a board, before its question is sent', () => {
    it('waits without showing, or offering to stop, the reply to another question that is still coming', () => {
        const view = show({ pending: { ...other, answer: 'Chat tab reply', status: 'streaming', error: null } });

        expect(view).not.toContain('Chat tab reply');
        expect(view).toContain('thinking');
        expect(view).not.toContain('>stop<');
    });

    it('does not show an earlier reply or an earlier failure', () => {
        expect(show({ messages: [{ id: '1', role: 'assistant', content: 'Earlier reply' }] })).not.toContain('Earlier reply');
        const failed = show({ pending: { ...other, answer: '', status: 'failed', error: { message: 'x', code: 'provider_error' } } });
        expect(failed).not.toContain('error notice');
    });
});
