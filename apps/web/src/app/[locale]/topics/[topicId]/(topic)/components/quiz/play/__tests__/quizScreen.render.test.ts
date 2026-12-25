import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import enGenerate from '../../../../../../../../../../messages/en/generate.json';
import enProviders from '../../../../../../../../../../messages/en/providers.json';
import enQuiz from '../../../../../../../../../../messages/en/quiz.json';
import viGenerate from '../../../../../../../../../../messages/vi/generate.json';
import viProviders from '../../../../../../../../../../messages/vi/providers.json';
import viQuiz from '../../../../../../../../../../messages/vi/quiz.json';
import QuizScreen from '../QuizScreen';
import { QuizSession } from '../quizSession.store';
import { SaveQueueSnapshot } from '../saveQueue.store';
import { blank, free, question, reply, setup } from './quizSession.fakes';

const language = vi.hoisted(() => ({ locale: 'en' as 'en' | 'vi' }));

vi.mock('next-intl', async (importOriginal) => {
    const { createTranslator } = await importOriginal<typeof import('next-intl')>();
    return {
        useLocale: () => language.locale,
        useTranslations: (namespace: 'quiz') => {
            const messages =
                language.locale === 'en'
                    ? { ...enQuiz, ...enGenerate, ...enProviders }
                    : { ...viQuiz, ...viGenerate, ...viProviders };
            return createTranslator({
                locale: language.locale,
                messages: messages as typeof enQuiz,
                namespace,
                onError: (error) => {
                    throw error;
                },
            });
        },
    };
});

// A closed menu renders nothing on a server; these show what it holds.
vi.mock('@/components/ui/dropdown-menu', async () => {
    const { createElement: element } = await import('react');
    const box = ({ children, value }: { children?: React.ReactNode; value?: string }) =>
        element('div', { 'data-value': value }, children);
    return {
        DropdownMenu: box,
        DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => children,
        DropdownMenuContent: box,
        DropdownMenuItem: box,
        DropdownMenuRadioGroup: box,
        DropdownMenuRadioItem: box,
        DropdownMenuSeparator: () => null,
    };
});

// The generator leads to Settings when no Provider is connected.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

vi.mock('../../../../context/TopicWorkspaceContext', () => ({
    useTopicWorkspace: () => ({ contentTextOrigin: { current: 'the lesson' } }),
}));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
    vi.useRealTimers();
    language.locale = 'en';
});

function screen(session: QuizSession, saves: SaveQueueSnapshot = {}) {
    const state = session.getSnapshot();
    return renderToStaticMarkup(
        createElement(QuizScreen, {
            topicId: 7,
            state,
            session,
            length: state.length,
            saves,
            onRetrySave: vi.fn(),
            onOpen: vi.fn(),
            mayFocus: () => false,
        }),
    );
}

/** Text, accessible names and placeholders, without the markup. */
const words = (view: string) =>
    view
        .replace(/<[^>]*>/g, (tag) =>
            [' ', ...Array.from(tag.matchAll(/(?:aria-label|placeholder)="([^"]*)"/g), (match) => match[1]), ' '].join(
                ' ',
            ),
        )
        .replace(/&#x27;/g, "'")
        .replace(/\s+/g, ' ');

const inBoth = (session: QuizSession, english: string[], vietnamese: string[], saves?: SaveQueueSnapshot) => {
    language.locale = 'en';
    const en = words(screen(session, saves));
    for (const text of english) expect(en).toContain(text);
    language.locale = 'vi';
    const viView = words(screen(session, saves));
    for (const text of vietnamese) expect(viView).toContain(text);
    language.locale = 'en';
};

async function started(...questions: Parameters<typeof setup>[0] & object) {
    const context = setup(questions);
    await context.session.start();
    return context;
}

/** The buttons' texts, in order. */
const buttons = (view: string) =>
    (view.match(/<button[^>]*>.*?<\/button>/g) ?? []).map((button) => words(button).trim());

describe('the question', () => {
    it('has the one line, the choices with their numbers and the hint', async () => {
        const { session } = await started(question(1), question(2));

        inBoth(
            session,
            ['Smart mix', 'What needs you most', 'All questions', 'Wrong', '10 questions', '1 of 2', 'History'],
            ['Trộn thông minh', 'Những câu bạn cần nhất', '10 câu hỏi', '1/2', 'Lịch sử'],
        );
        inBoth(session, ['Question 1', '1 right', '2 wrong', '3 other', 'Hint'], ['Question 1', 'Gợi ý']);
        inBoth(session, ['Edit questions', 'Question health', 'More'], ['Sửa câu hỏi', 'Sức khỏe câu hỏi', 'Thêm']);
        expect(screen(session).match(/data-piece/g)).toHaveLength(2);
        expect(words(screen(session))).not.toContain('Due questions');
    });

    it('has a live region before there is anything to announce', async () => {
        const { session } = await started(question(1));

        expect(screen(session)).toMatch(/<p role="status" aria-live="polite" class="sr-only"><\/p>/);
    });

    it('after a right answer offers "I guessed" and "Why?" while the time runs', async () => {
        const { session } = await started(question(1), question(2));
        session.choose(0);

        inBoth(session, ['Correct', 'I guessed', 'Why?'], ['Chính xác', 'Tôi đoán', 'Vì sao?']);
        const view = screen(session);
        expect(view).toContain('aria-pressed="false"');
        expect(view).toContain('data-testid="time-left"');
        expect(view).toContain('animation-duration:1500ms');
        expect(view).toContain('motion-reduce:animate-none');
        expect(view).toMatch(/role="status"[^>]*>Correct</);
        expect(buttons(view)).not.toContain('Next');
        expect(buttons(view)).not.toContain('Hint');

        session.toggleGuessed();
        expect(screen(session)).toContain('aria-pressed="true"');
        inBoth(session, ['Marked as a guess'], ['Đã đánh dấu là đoán']);
    });

    it('after "Why?" shows the explanation and waits for Next', async () => {
        const { session } = await started(question(1), question(2));
        session.choose(0);
        session.showExplanation();

        inBoth(session, ['because', 'Next'], ['because', 'Tiếp']);
        expect(screen(session)).not.toContain('time-left');
        expect(buttons(screen(session))).not.toContain('I guessed');
    });

    it('after a wrong answer says so with words and marks both choices', async () => {
        const { session } = await started(question(1), question(2));
        session.choose(1);

        inBoth(
            session,
            ['Not quite', 'because', 'Next', 'Correct answer', 'Your answer, not correct'],
            ['Chưa đúng', 'Tiếp', 'Đáp án đúng', 'Bạn đã chọn, chưa đúng'],
        );
    });

    it('asks for a blank, then gives the answer it was not', async () => {
        const { session, api } = await started(blank(1), question(2));

        inBoth(session, ['Type the missing word', 'Check'], ['Nhập từ còn thiếu', 'Kiểm tra']);

        api.checkAnswer.mockResolvedValueOnce({ similarityAnswer: 0, score: 0, maxScore: 4, isCorrect: false });
        session.setDraft('the atom');
        await session.check();

        inBoth(session, ['The answer is The cell.', 'Not quite'], ['Đáp án là The cell.', 'Chưa đúng']);
    });

    it('shows a free response beside the suggested answer', async () => {
        const { session } = await started(free(1), question(2));

        inBoth(session, ['Type your answer', 'Check'], ['Nhập câu trả lời của bạn', 'Kiểm tra']);

        session.setDraft('mine');
        await session.check();

        inBoth(
            session,
            ['Your answer', 'mine', 'Suggested answer', 'A suggested answer', 'Correct', 'I guessed', 'Next'],
            ['Câu trả lời của bạn', 'Đáp án gợi ý', 'Chính xác', 'Tiếp'],
        );
        expect(screen(session)).not.toContain('time-left');
    });

    it('asks the Learner when the answer check fails', async () => {
        const { session, api } = await started(free(1), question(2));
        api.checkAnswer.mockRejectedValueOnce(new Error('down'));
        session.setDraft('mine');
        await session.check();

        inBoth(
            session,
            ["Couldn't check this one. Does your answer match?", 'No, I was wrong', 'Yes, I was right'],
            ['Không chấm được câu này', 'Không, tôi sai', 'Có, tôi đúng'],
        );
        expect(words(screen(session))).not.toContain('AI');
    });

    it('offers Back from the second question', async () => {
        const { session } = await started(question(1), question(2));
        expect(buttons(screen(session))).not.toContain('Back');

        session.choose(1);
        session.next();

        inBoth(session, ['Back'], ['Quay lại']);
    });

    it('keeps the menu label of a quiz of due questions, without a menu row for it', async () => {
        const { session } = setup([question(1)]);
        await session.start({ type: 'due' });

        inBoth(session, ['Due questions'], ['Câu hỏi đến hạn']);
        expect(screen(session)).not.toContain('data-value="due"><span');
    });
});

describe('the results', () => {
    async function finished(...right: boolean[]) {
        const context = await started(...right.map((_, index) => question(index + 1)));
        for (const isRight of right) {
            context.session.choose(isRight ? 0 : 1);
            context.session.next();
        }
        return context;
    }

    it('show the score, the missed questions and what to do next', async () => {
        const { session } = await finished(true, false, false);

        inBoth(
            session,
            ['1 of 3 right', 'Retry 2 wrong ones', 'Another quiz', 'Show all 3 questions', 'Question 2', 'Question 3'],
            ['Đúng 1/3', 'Làm lại 2 câu sai', 'Làm quiz khác', 'Xem cả 3 câu hỏi'],
        );
        inBoth(session, ['Your answer: wrong', 'Right answer: right'], ['Đáp án đúng: right']);
        expect(words(screen(session))).not.toContain('Question 1');
    });

    it('have only "Another quiz", as the main button, with nothing wrong', async () => {
        const { session } = await finished(true, true);
        const view = screen(session);

        expect(words(view)).not.toContain('Retry');
        expect(view).toMatch(/<button class="[^"]*bg-primary[^"]*"[^>]*>Another quiz</);
    });

    it('mark a practice run', async () => {
        const { session } = await finished(false);
        session.retryWrong();
        inBoth(session, ['Practice run, nothing is saved'], ['Lượt luyện tập, không lưu lại']);

        session.choose(0);
        session.next();

        inBoth(session, ['Practice run, nothing was saved'], ['Lượt luyện tập, không lưu lại']);
    });

    it('say when answers are still unsaved, or were refused', async () => {
        const { session } = await finished(true);
        const retrying = { 'key-1': { unsaved: 2, failed: 0, retrying: true } };
        const refused = { 'key-1': { unsaved: 0, failed: 1, retrying: false } };

        inBoth(session, ['2 answers are not saved yet.', 'Retry'], ['Còn 2 câu trả lời chưa lưu được.'], retrying);
        inBoth(session, ['1 answer could not be saved.'], ['Không lưu được 1 câu trả lời.'], refused);
        expect(words(screen(session, { 'key-1': { unsaved: 1, failed: 0, retrying: false } }))).not.toContain('saved');
    });
});

describe('the other states', () => {
    it('are all caught up, with the next review and "Practice anyway"', async () => {
        vi.setSystemTime(new Date(2026, 11, 25, 12));
        const { session, api } = setup();
        api.next.mockResolvedValue(reply([], { nextReview: new Date(2026, 11, 26, 7).toISOString() }));
        await session.start();

        inBoth(
            session,
            ['All caught up', 'Your next review is tomorrow.', 'Practice anyway', 'History'],
            ['Đã hoàn thành hết', 'Lần ôn tiếp theo là ngày mai.', 'Vẫn luyện tập'],
        );

        api.next.mockResolvedValue(reply([], { nextReview: new Date(2027, 0, 3, 7).toISOString() }));
        await session.start();

        inBoth(session, ['Your next review is on January 3.'], ['3 tháng 1']);
    });

    it('have no questions, and no line above them', async () => {
        const { session, api } = setup();
        api.next.mockResolvedValue(reply([], { hasQuestions: false }));
        await session.start();

        inBoth(
            session,
            ['No questions yet', 'AI writes them from this lesson, then your quiz starts.', 'Write my own'],
            ['Chưa có câu hỏi nào', 'Tự viết', 'Tạo 10 câu hỏi'],
        );
        // Nothing but these two: the generator's "customize" button is left out.
        expect(buttons(screen(session))).toEqual(['Create 10 questions', 'Write my own']);
    });

    it('load quietly, and offer to try again when that fails', async () => {
        const { session, api } = setup();
        inBoth(session, ['Loading the quiz', 'Smart mix'], ['Đang tải quiz']);

        api.next.mockRejectedValueOnce(new Error('down'));
        await session.start();

        inBoth(session, ['Could not load the quiz.', 'Retry'], ['Không tải được quiz.', 'Thử lại']);
    });
});
