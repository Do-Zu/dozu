import { createElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enQuiz from '../../../../../../../../../../messages/en/quiz.json';
import viQuiz from '../../../../../../../../../../messages/vi/quiz.json';
import { QuizHistoryView } from '../QuizHistory';
import QuizNoQuestions from '../QuizNoQuestions';
import { QuizPastResultView } from '../QuizPastResult';
import QuizSubPage from '../QuizSubPage';
import { mapResultDetail } from '../quizResult.utils';

const language = vi.hoisted(() => ({ locale: 'en' as 'en' | 'vi' }));
const generator = vi.hoisted(() => ({
    execute: vi.fn(),
    onSuccess: undefined as undefined | ((data: unknown) => void),
    presses: [] as { label: ReactNode; press?: () => void }[],
}));
const save = vi.hoisted(() => vi.fn());

vi.mock('next-intl', async (importOriginal) => {
    const { createTranslator } = await importOriginal<typeof import('next-intl')>();
    return {
        useLocale: () => language.locale,
        useTranslations: (namespace: 'quiz') => {
            const messages = language.locale === 'en' ? enQuiz : viQuiz;
            // The shared generator's own words are not what is tested here.
            if (!namespace.startsWith('quiz')) return (key: string) => key;
            return createTranslator({ locale: language.locale, messages, namespace });
        },
    };
});
vi.mock('../../../../context/TopicWorkspaceContext', () => ({
    useTopicWorkspace: () => ({ contentTextOrigin: { current: 'the lesson' } }),
}));
vi.mock('@/hooks/generate/useGenerateStream', () => ({
    default: (options: { onSuccess: (data: unknown) => void }) => {
        generator.onSuccess = options.onSuccess;
        return { status: 'idle', isGenerating: false, items: [], text: '', error: null, execute: generator.execute };
    },
}));
vi.mock('../generatedQuestions.utils', () => ({ saveGeneratedQuestions: save }));
// Without a DOM nothing can be clicked, so what each button does is kept here.
vi.mock('@/components/ui/button', async () => {
    const { createElement: element, forwardRef } = await import('react');
    return {
        Button: forwardRef(function TestButton(
            { children, onClick }: { children?: ReactNode; onClick?: () => void },
            ref,
        ) {
            void ref;
            generator.presses.push({ label: children, press: onClick });
            return element('button', null, children);
        }),
    };
});

const words = (view: string) =>
    view
        .replace(/<[^>]*?aria-label="([^"]*)"[^>]*>/g, ' $1 ')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ');

const inBoth = (render: () => string, english: string[], vietnamese: string[]) => {
    language.locale = 'en';
    const en = words(render());
    for (const text of english) expect(en).toContain(text);
    language.locale = 'vi';
    const viView = words(render());
    for (const text of vietnamese) expect(viView).toContain(text);
    language.locale = 'en';
};

beforeEach(() => {
    generator.presses.length = 0;
    generator.execute.mockReset();
    save.mockReset();
});

describe('the history', () => {
    const show = (history: Parameters<typeof QuizHistoryView>[0]['history']) => () =>
        renderToStaticMarkup(createElement(QuizHistoryView, { history, onRetry: vi.fn(), onOpen: vi.fn() }));

    it('lists a row per quiz', () => {
        const row = {
            quizResultId: 1,
            quizId: 2,
            name: 'Old',
            type: 'all' as const,
            correctAnswersCount: 18,
            questionsCount: 24,
            answeredCount: 24,
            timeReviewed: '2020-03-04T05:06:00.000Z',
            finishedAt: '2020-03-04T05:06:00.000Z',
        };

        inBoth(show({ status: 'ready', data: [row] }), ['All questions', '18 of 24'], ['Tất cả câu hỏi', '18/24']);
    });

    it('says when it is loading, empty or could not be read', () => {
        inBoth(show({ status: 'loading' }), ['Loading'], ['Đang tải']);
        inBoth(show({ status: 'ready', data: [] }), ['No quiz has been taken yet.'], ['Bạn chưa làm bài quiz nào.']);
        inBoth(
            show({ status: 'error' }),
            ['Could not load the history.', 'Retry'],
            ['Không thể tải lịch sử quiz.', 'Thử lại'],
        );
    });

    it('opens in place of the quiz with a way back', () => {
        const props = { title: 'History', backLabel: 'Back to quiz', onBack: vi.fn(), children: 'rows' };
        const view = renderToStaticMarkup(createElement(QuizSubPage, props));

        expect(words(view)).toContain('History');
        expect(generator.presses).toHaveLength(1);
    });
});

describe('a past result', () => {
    const data = mapResultDetail({
        quizResultId: 1,
        quizId: 2,
        name: 'Old',
        type: 'smart',
        correctAnswersCount: 0,
        questionsCount: 10,
        answeredCount: 1,
        timeReviewed: '2020-03-04T05:06:00.000Z',
        finishedAt: null,
        questions: [
            {
                questionId: 1,
                questionText: 'What is it?',
                choices: ['A cell'],
                correctIndex: 0,
                questionType: 'Free Response',
                explain: null,
                userAnswerCorrect: false,
                userAnswerIndex: null,
                userAnswerText: null,
            },
        ],
    });
    const render = () =>
        renderToStaticMarkup(
            createElement(QuizPastResultView, { result: { status: 'ready', data }, onRetry: vi.fn() }),
        );

    it('shows the answers given, without Retry or "Another quiz"', () => {
        inBoth(
            render,
            ['1 of 10 answered', '0 right', 'What is it?', 'Your answer was not saved', 'A cell'],
            ['Đã trả lời 1/10', 'Đúng 0 câu', 'Câu trả lời của bạn không được lưu'],
        );
        expect(words(render())).not.toContain('Another quiz');
        expect(words(render())).not.toContain('Retry');
        expect(render().match(/data-piece="todo"/g)).toHaveLength(9);
    });

    it('offers to try again when it could not be read', () => {
        inBoth(
            () =>
                renderToStaticMarkup(
                    createElement(QuizPastResultView, { result: { status: 'error' }, onRetry: vi.fn() }),
                ),
            ['Could not load this quiz.', 'Retry'],
            ['Không tải được bài quiz này.'],
        );
    });
});

describe('creating the first questions', () => {
    const generated = [{ q: 'Q', o: ['a'], idx: 0 }];

    function shown(onCreated = vi.fn()) {
        renderToStaticMarkup(createElement(QuizNoQuestions, { topicId: 7, onCreated, onWriteOwn: vi.fn() }));
        return onCreated;
    }

    it('asks for ten questions of the usual types at medium difficulty', () => {
        shown();

        // The button's handler is the only one that starts the generator.
        generator.presses.forEach(({ press }) => press?.());

        expect(generator.execute).toHaveBeenCalledTimes(1);
        expect(generator.execute).toHaveBeenCalledWith({
            content: 'the lesson',
            type: 'quiz',
            options: {
                commonGenerateOptions: {
                    numberOfItem: 10,
                    difficulty: 'Medium',
                    focus: '',
                    listType: ['Multiple Choice', 'Free Response', 'True or False', 'Fill in the blank'],
                },
            },
        });
    });

    it('saves them once and then starts the quiz', async () => {
        save.mockResolvedValue(1);
        const onCreated = shown();

        generator.onSuccess!(generated);
        generator.onSuccess!(generated);
        await vi.waitFor(() => expect(onCreated).toHaveBeenCalled());

        expect(save).toHaveBeenCalledTimes(1);
        expect(save).toHaveBeenCalledWith(7, generated);
        expect(onCreated).toHaveBeenCalledTimes(1);
    });

    it('does not start a quiz when nothing could be saved', async () => {
        save.mockResolvedValue(0);
        const onCreated = shown();

        generator.onSuccess!(generated);
        await Promise.resolve();

        expect(onCreated).not.toHaveBeenCalled();
    });
});
