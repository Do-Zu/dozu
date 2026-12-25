import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blank, free, inQuestion, inResults, question, setup } from './quizSession.fakes';
import { INextQuestion, IAnswerCheck } from '../quizPlay.types';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

async function started(questions: INextQuestion[] = [question(1), question(2)]) {
    const context = setup(questions);
    await context.session.start();
    return context;
}

const answers = (sent: { answer: unknown }[]) => sent.map((body) => body.answer);

const verdict = (isCorrect: boolean): IAnswerCheck => ({ similarityAnswer: 0, score: 0, maxScore: 4, isCorrect });

describe('choosing an answer', () => {
    it('saves a wrong one at once, shows the explanation and waits for Next', async () => {
        const { session, sent } = await started();

        session.choose(3);

        expect(inQuestion(session)).toMatchObject({
            status: 'wrong',
            answerIndex: 3,
            explanationShown: true,
            advancing: false,
            canNext: true,
            canGuess: false,
            pieces: ['wrong', 'todo'],
        });
        expect(sent).toEqual([
            {
                quizKey: 'key-1',
                topicId: 7,
                type: 'smart',
                questionsCount: 2,
                answer: { questionId: 1, correct: false, userAnswerIndex: 3 },
            },
        ]);
        await wait(60_000);
        expect(inQuestion(session).position).toBe(0);

        session.next();
        expect(inQuestion(session)).toMatchObject({ position: 1, status: 'answering', pieces: ['wrong', 'current'] });
        expect(sent).toHaveLength(1);
    });

    it('saves a right one when the next question appears after 1.5 seconds', async () => {
        const { session, sent } = await started();

        session.choose(0);
        expect(inQuestion(session)).toMatchObject({ status: 'right', advancing: true, canGuess: true });
        await wait(1499);
        expect(sent).toHaveLength(0);

        await wait(1);
        expect(inQuestion(session).position).toBe(1);
        expect(answers(sent)).toEqual([{ questionId: 1, correct: true, userAnswerIndex: 0, confidence: 2 }]);
    });

    it('lets "I guessed" change the answer until it is saved, without stopping the timer', async () => {
        const { session, sent } = await started();
        session.choose(0);

        session.toggleGuessed();
        session.toggleGuessed();
        session.toggleGuessed();
        expect(inQuestion(session)).toMatchObject({ guessed: true, advancing: true });
        await wait(1500);

        expect(answers(sent)).toMatchObject([{ confidence: 1 }]);
    });

    it('saves and waits when "Why?" is pressed, after which the guess is settled', async () => {
        const { session, sent } = await started();
        session.choose(0);

        session.showExplanation();

        expect(inQuestion(session)).toMatchObject({ explanationShown: true, advancing: false, canGuess: false });
        session.toggleGuessed();
        expect(inQuestion(session).guessed).toBe(false);
        expect(sent).toHaveLength(1);
        await wait(5000);
        expect(inQuestion(session).position).toBe(0);

        session.next();
        expect(sent).toHaveLength(1);
    });

    it('has no "Why?" without an explanation', async () => {
        const { session, sent } = await started([question(1, { explain: '  ' }), question(2)]);
        session.choose(0);

        session.showExplanation();

        expect(inQuestion(session)).toMatchObject({ explanationShown: false, advancing: true });
        expect(sent).toHaveLength(0);
    });

    it('takes only the first answer, and none for a choice that is not shown', async () => {
        const { session, sent } = await started();

        session.choose(2);
        session.choose(9);
        expect(inQuestion(session).status).toBe('answering');
        session.choose(1);
        session.choose(0);
        session.next();
        session.next();

        expect(sent).toHaveLength(1);
        expect(inQuestion(session)).toMatchObject({ position: 1, status: 'answering' });
    });

    it('does nothing with "Why?" or Next before an answer', async () => {
        const { session } = await started();

        session.showExplanation();
        session.next();

        expect(inQuestion(session)).toMatchObject({ position: 0, explanationShown: false, canNext: false });
    });

    it('shows the hint when asked', async () => {
        const { session } = await started();

        session.showHint();

        expect(inQuestion(session).hintShown).toBe(true);
        session.choose(1);
        session.next();
        expect(inQuestion(session).hintShown).toBe(false);
    });

    it('goes to the results after the last answer', async () => {
        const { session, sent } = await started();
        session.choose(1);
        session.next();
        session.choose(0);
        await wait(1500);

        expect(sent).toHaveLength(2);
        expect(inResults(session)).toMatchObject({ practice: false, quizKey: 'key-1' });
        expect(inResults(session).result).toMatchObject({ type: 'smart', correct: 1, total: 2, answered: 2 });
        expect(inResults(session).result.items).toMatchObject([
            { correct: false, answerIndex: 1, answerText: 'wrong', correctText: 'right' },
            { correct: true, answerIndex: 0, answerText: 'right', correctText: 'right' },
        ]);
    });
});

describe('typing an answer', () => {
    it('takes an exact blank as right without a check', async () => {
        const { session, api, sent } = await started([blank(1), question(2)]);

        session.setDraft('  the   cell ');
        await session.check();

        expect(api.checkAnswer).not.toHaveBeenCalled();
        expect(inQuestion(session)).toMatchObject({ status: 'right', advancing: true, answerText: 'the   cell' });
        await wait(1500);
        expect(answers(sent)).toEqual([
            { questionId: 1, correct: true, userAnswerIndex: null, userAnswerText: 'the   cell', confidence: 2 },
        ]);
    });

    it('asks the answer check about another blank, once however often Check is pressed', async () => {
        const { session, api, sent } = await started([blank(1), question(2)]);
        api.checkAnswer.mockResolvedValue(verdict(false));

        session.setDraft('a nucleus');
        const checked = session.check();
        void session.check();
        expect(inQuestion(session).status).toBe('checking');
        session.setDraft('something else');
        await checked;

        expect(api.checkAnswer).toHaveBeenCalledTimes(1);
        expect(api.checkAnswer).toHaveBeenCalledWith({
            topicId: 7,
            question: 'Question 1',
            questionType: 'Fill in the blank',
            pattern: 'The cell',
            query: 'a nucleus',
        });
        expect(inQuestion(session)).toMatchObject({ status: 'wrong', draft: 'a nucleus' });
        expect(answers(sent)).toEqual([
            { questionId: 1, correct: false, userAnswerIndex: null, userAnswerText: 'a nucleus' },
        ]);
    });

    it('refuses an empty answer', async () => {
        const { session, api } = await started([free(1)]);

        session.setDraft('   ');
        await session.check();

        expect(api.checkAnswer).not.toHaveBeenCalled();
        expect(inQuestion(session).status).toBe('answering');
    });

    it.each([
        ['Next', (s: Awaited<ReturnType<typeof started>>['session']) => s.next()],
        ['Back', (s: Awaited<ReturnType<typeof started>>['session']) => s.back()],
        ['leaving', (s: Awaited<ReturnType<typeof started>>['session']) => s.dispose()],
    ])('keeps a right free response on screen and saves it on %s', async (_name, act) => {
        const { session, sent } = await started([question(1), free(2), question(3)]);
        session.choose(1);
        session.next();
        session.setDraft('my answer');
        await session.check();

        await wait(60_000);
        expect(inQuestion(session)).toMatchObject({ status: 'right', advancing: false, position: 1, canGuess: true });
        expect(sent).toHaveLength(1);

        act(session);
        expect(answers(sent)[1]).toMatchObject({ questionId: 2, correct: true, confidence: 2 });
        session.dispose();
        expect(sent).toHaveLength(2);
    });

    it.each([
        ['Yes, I was right', true, { correct: true, confidence: 2 }],
        ['No, I was wrong', false, { correct: false }],
    ])('asks the Learner when the check fails: "%s" is saved at once', async (_label, right, saved) => {
        const { session, api, sent } = await started([free(1), question(2)]);
        api.checkAnswer.mockRejectedValue(new Error('offline'));
        session.setDraft('mine');
        await session.check();
        expect(inQuestion(session)).toMatchObject({ status: 'selfCheck', canNext: false, pieces: ['current', 'todo'] });
        expect(sent).toHaveLength(0);

        session.selfMark(right);
        session.selfMark(!right);

        expect(inQuestion(session)).toMatchObject({ status: right ? 'right' : 'wrong', canGuess: false });
        expect(answers(sent)).toEqual([{ questionId: 1, userAnswerIndex: null, userAnswerText: 'mine', ...saved }]);
    });

    it('ignores a check that comes back after the Learner left that quiz', async () => {
        const { session, api, sent } = await started([free(1), question(2)]);
        let answerCheck!: (result: IAnswerCheck) => void;
        api.checkAnswer.mockReturnValue(new Promise((resolve) => (answerCheck = resolve)));
        session.setDraft('mine');
        const checked = session.check();

        await session.start();
        answerCheck(verdict(false));
        await checked;

        expect(inQuestion(session)).toMatchObject({ quizKey: 'key-2', status: 'answering', draft: '' });
        expect(sent).toHaveLength(0);
    });
});

describe('leaving a quiz', () => {
    it.each([
        ['closing it', async (s: Awaited<ReturnType<typeof started>>['session']) => s.dispose()],
        ['starting another', async (s: Awaited<ReturnType<typeof started>>['session']) => s.start()],
        ['changing the length', async (s: Awaited<ReturnType<typeof started>>['session']) => s.setLength(5)],
    ])('saves a right answer still on screen when %s', async (_name, leave) => {
        const { session, sent } = await started();
        session.choose(0);

        await leave(session);
        await wait(5000);

        expect(answers(sent)).toEqual([{ questionId: 1, correct: true, userAnswerIndex: 0, confidence: 2 }]);
    });

    it('queues that answer before waiting for the queue', async () => {
        const { session, queue } = await started();
        session.choose(0);

        await session.start();

        expect(queue.push.mock.invocationCallOrder[0]).toBeLessThan(queue.whenIdle.mock.invocationCallOrder[1]);
    });

    it('can be started again after being closed', async () => {
        const { session } = await started();

        session.dispose();
        expect(session.getSnapshot().phase).toBe('loading');
        await session.start();

        expect(inQuestion(session).position).toBe(0);
    });
});
