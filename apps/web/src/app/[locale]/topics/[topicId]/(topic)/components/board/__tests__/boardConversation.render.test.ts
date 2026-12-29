import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enBoard from '../../../../../../../../../messages/en/lessonBoard.json';
import viBoard from '../../../../../../../../../messages/vi/lessonBoard.json';
import type { BoardMessage, BoardSnapshot } from '../../../types/lessonBoard.type';
import BoardConversation from '../BoardConversation';

const setup = vi.hoisted(() => ({ locale: 'en' as 'en' | 'vi', state: null as unknown }));

vi.mock('next-intl', async (importOriginal) => {
    const { createTranslator } = await importOriginal<typeof import('next-intl')>();
    return {
        useLocale: () => setup.locale,
        useTranslations: (namespace: string) =>
            createTranslator({ locale: setup.locale, messages: setup.locale === 'en' ? enBoard : viBoard, namespace: namespace as never }),
    };
});
vi.mock('../../../context/LessonBoardContext', () => ({
    useLessonBoard: () => ({ state: setup.state, store: { reveal: vi.fn(), stopAnswer: vi.fn() } }),
}));
vi.mock('../../../context/TopicWorkspaceContext', () => ({
    useTopicWorkspace: () => ({ seekToPaused: vi.fn(), setPageNumber: vi.fn() }),
}));
// the chat's own reader of places is tested with the chat: here the text it is given is what counts
vi.mock('../../chat/ChatMarkdown', () => ({
    default: ({ text }: { text: string }) => createElement('span', { dataMarkdown: true }, text),
}));

const view = {
    shape: 'map' as const,
    question: 'q',
    parts: [
        { id: 'a', title: 'Driver', note: '', source: 'lesson' as const, at: '12:10' },
        { id: 'b', title: '?', note: '', source: 'lesson' as const, at: '' },
    ],
    links: [],
    slotPartId: 'b',
};

const board = (messages: BoardMessage[], over: Partial<BoardSnapshot> = {}) =>
    ({ boardId: 1, passage: { kind: 'video', start: 0, end: 1 }, view, messages, answer: null, ...over }) as unknown as BoardSnapshot;

const show = (messages: BoardMessage[], over: Partial<BoardSnapshot> = {}, asking: unknown = null, mode: 'answer' | 'question' = 'answer') => {
    setup.state = { board: board(messages, over), asking, askError: null, revealing: false, mode };
    return renderToStaticMarkup(createElement(BoardConversation));
};

const user = (text: string, extra: Partial<BoardMessage> = {}): BoardMessage => ({ id: 'u', role: 'user', text, sentAt: 1, ...extra });
const tutor = (text: string, extra: Partial<BoardMessage> = {}): BoardMessage => ({ id: 't', role: 'tutor', text, sentAt: 1, ...extra });

beforeEach(() => {
    setup.locale = 'en';
});

describe('the questions about a board', () => {
    it('names the parts an answer lit in words, and announces them to a screen reader only for an answer that is being written now', () => {
        const saved = show([user('why?'), tutor('The Driver asks first [12:24].', { lit: ['a'] })]);
        expect(saved).toContain('On the board: Driver');
        expect(saved).toMatch(/role="status"/);
        // an answer saved earlier is on screen after a reload: nothing is announced for it
        expect(saved).not.toContain('The answer points at');

        const live = show([], {}, { id: 'x', question: 'why?', partId: null, text: 'The Driver', lit: ['a'], offersAnswer: false, sentAt: 2 });
        expect(live).toContain('The answer points at Driver on the board.');
    });

    it('calls the empty box "the empty box" until it is filled, then by its text', () => {
        const lit = [user('q'), tutor('See the box.', { lit: ['b'] })];
        expect(show(lit)).toContain('On the board: the empty box');
        expect(show(lit, { answer: { title: 'Launches executors', idea: [], at: '12:38', quote: '' } })).toContain('On the board: Launches executors');
    });

    it('says what is not from this lesson, in words, and never shows the mark', () => {
        const view = show([user('q'), tutor('The lesson says so [12:24]. [general] By default one task runs per core.')]);
        expect(view).toContain('General knowledge, not from this lesson');
        expect(view).not.toContain('[general]');
    });

    it('marks a stopped answer and keeps its text', () => {
        const view = show([user('q'), tutor('Half an answ', { stopped: true })]);
        expect(view).toContain('You stopped this answer');
        expect(view).toContain('Half an answ');
    });

    it('brings "Show the answer" beside a reply that offers it, until the box is filled', () => {
        const offered = [user('just tell me'), tutor('The button shows it.', { offersAnswer: true })];
        expect(show(offered)).toContain('Show the answer');
        expect(show(offered, { answer: { title: 't', idea: [], at: '', quote: '' } })).not.toContain('Show the answer');
        expect(show([user('q'), tutor('Plain.')])).not.toContain('Show the answer');
    });

    it('never shows a part mark or the mark of the button as text, even when one slips through', () => {
        const view = show([user('q'), tutor('The Driver [#a] asks. [show-answer]', { lit: ['a'] })]);
        expect(view).not.toContain('[#a]');
        expect(view).not.toContain('show-answer');
    });

    it('writes what the learner and the tutor wrote as text, never as HTML', () => {
        const view = show([user('<img src=x onerror=alert(1)>'), tutor('<script>alert(1)</script>')]);
        expect(view).not.toContain('<img');
        expect(view).not.toContain('<script');
        expect(view).toContain('&lt;img');
    });

    it('shows the answer being written with the words so far and says it is writing', () => {
        const view = show([], {}, { id: 'x', question: 'why?', partId: 'a', text: 'The Dri', lit: ['a'], offersAnswer: false, sentAt: 2 });
        expect(view).toContain('why?');
        expect(view).toContain('The Dri');
        expect(view).toContain('Writing');
        expect(view).toContain('About Driver');
        expect(view).toContain('aria-busy="true"');
    });

    it('puts a Stop button beside "Writing" when the question box is not on screen to hold it, and never two', () => {
        const asking = { id: 'x', question: 'why?', partId: null, text: 'The Dri', lit: [], offersAnswer: false, sentAt: 2 };
        const stops = (html: string) => html.match(/>Stop</g)?.length ?? 0;

        expect(stops(show([], {}, asking, 'answer'))).toBe(1);
        // in the question box the Stop button is in the box itself
        expect(stops(show([], {}, asking, 'question'))).toBe(0);
        expect(stops(show([user('q'), tutor('Done.')], {}, null, 'answer'))).toBe(0);
    });

    it('is nothing at all before the first question', () => {
        expect(show([])).toBe('');
    });

    it('speaks Vietnamese', () => {
        setup.locale = 'vi';
        const view = show([user('q'), tutor('Một nửa', { stopped: true, lit: ['a'] })]);
        expect(view).toContain('Bạn đã dừng câu trả lời này');
        expect(view).toContain('Trên bảng: Driver');
    });
});
