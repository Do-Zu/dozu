import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { free, inQuestion, inResults, question, setup } from './quizSession.fakes';
import { IAnswerCheck, INextQuestion } from '../quizPlay.types';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

async function started(questions: INextQuestion[] = [question(1), question(2), question(3)]) {
    const context = setup(questions);
    await context.session.start();
    return context;
}

describe('Back', () => {
    it('shows earlier questions read only, and Next returns to the current one', async () => {
        const { session, sent } = await started();
        expect(inQuestion(session).canBack).toBe(false);
        session.back();
        session.choose(1);
        session.next();
        session.choose(1);
        session.next();

        session.back();
        session.back();
        session.choose(0);
        expect(inQuestion(session)).toMatchObject({
            position: 0,
            review: true,
            status: 'wrong',
            answerIndex: 1,
            canBack: false,
            canNext: true,
            pieces: ['wrong', 'wrong', 'current'],
        });

        session.next();
        session.next();
        expect(inQuestion(session)).toMatchObject({ position: 2, review: false, status: 'answering' });
        expect(sent).toHaveLength(2);
    });

    it('saves a right answer and stops its timer, so that it waits for Next on return', async () => {
        const { session, sent } = await started();
        session.choose(1);
        session.next();
        session.choose(0);

        session.back();
        expect(sent).toHaveLength(2);
        await wait(5000);
        expect(inQuestion(session)).toMatchObject({ position: 0, advancing: false });

        session.next();
        await wait(5000);
        expect(inQuestion(session)).toMatchObject({
            position: 1,
            review: false,
            status: 'right',
            advancing: false,
            canGuess: false,
        });
        session.next();
        expect(inQuestion(session).position).toBe(2);
        expect(sent).toHaveLength(2);
    });

    it('keeps a check that comes back meanwhile for its own question, without moving on', async () => {
        const { session, api, sent } = await started([question(1), free(2), question(3)]);
        let answerCheck!: (result: IAnswerCheck) => void;
        api.checkAnswer.mockReturnValue(new Promise((resolve) => (answerCheck = resolve)));
        session.choose(1);
        session.next();
        session.setDraft('mine');
        const checked = session.check();

        session.back();
        answerCheck({ similarityAnswer: 0.2, score: 1, maxScore: 4, isCorrect: false });
        await checked;

        expect(inQuestion(session)).toMatchObject({ position: 0, pieces: ['wrong', 'wrong', 'todo'] });
        expect(sent).toHaveLength(2);
        session.next();
        expect(inQuestion(session)).toMatchObject({ position: 1, review: false, status: 'wrong', answerText: 'mine' });
    });
});

describe('Retry wrong ones', () => {
    /** A finished quiz with questions 1 and 3 wrong. */
    async function finished() {
        const context = await started();
        const { session } = context;
        await session.start({ type: 'weak' });
        session.choose(1);
        session.next();
        session.choose(0);
        await wait(1500);
        session.choose(3);
        session.next();
        return context;
    }

    it('practises only the wrong questions, saving nothing', async () => {
        const { session, sent, api } = await finished();
        expect(sent).toHaveLength(3);
        const loads = api.next.mock.calls.length;

        session.retryWrong();
        expect(inQuestion(session)).toMatchObject({
            practice: true,
            position: 0,
            total: 2,
            status: 'answering',
            question: { questionId: 1 },
            pieces: ['current', 'todo'],
        });
        session.choose(0);
        expect(inQuestion(session)).toMatchObject({ canGuess: false, advancing: true });
        await wait(1500);
        session.choose(1);
        session.next();

        expect(sent).toHaveLength(3);
        expect(api.next).toHaveBeenCalledTimes(loads);
        expect(inResults(session)).toMatchObject({ practice: true, result: { correct: 1, total: 2 } });
    });

    it('can be repeated on what was wrong in the practice, until nothing is', async () => {
        const { session } = await finished();
        session.retryWrong();
        session.choose(0);
        await wait(1500);
        session.choose(1);
        session.next();

        session.retryWrong();
        expect(inQuestion(session)).toMatchObject({ total: 1, question: { questionId: 3 } });
        session.choose(0);
        await wait(1500);
        session.retryWrong();

        expect(inResults(session).result).toMatchObject({ correct: 1, total: 1 });
    });

    it('is followed by another quiz of the original type', async () => {
        const { session, api } = await finished();
        session.retryWrong();

        await session.another();

        expect(api.next).toHaveBeenLastCalledWith(7, 'weak', 10);
        expect(inQuestion(session).practice).toBe(false);
    });
});
