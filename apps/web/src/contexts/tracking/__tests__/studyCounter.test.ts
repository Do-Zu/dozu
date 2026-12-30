import { describe, expect, it } from 'vitest';
import { IDLE_LIMIT_MS, StudyCounter } from '../studyCounter';

const SECOND = 1000;

describe('StudyCounter', () => {
    it('reports a finished session once, so leaving the page adds nothing', () => {
        const counter = new StudyCounter(0);
        counter.input(20 * SECOND);
        counter.setRated(1, 1);

        expect(counter.take(20 * SECOND)).toMatchObject({ activeMs: 20 * SECOND, items: 1, correct: 1 });
        // the learner looks at the "all done" screen, then leaves
        counter.input(40 * SECOND);
        expect(counter.take(45 * SECOND)).toBeNull();
    });

    it('reports only what was studied since the last report', () => {
        const counter = new StudyCounter(0);
        counter.setRated(1, 1);
        counter.take(10 * SECOND);

        counter.input(30 * SECOND);
        counter.setRated(3, 2);

        expect(counter.take(30 * SECOND)).toMatchObject({ activeMs: 20 * SECOND, items: 2, correct: 1 });
    });

    it('stops counting once the learner has been idle', () => {
        const counter = new StudyCounter(0);
        const report = counter.take(20 * 60 * SECOND);

        expect(report?.activeMs).toBe(IDLE_LIMIT_MS);
    });

    it('does not count the time the window was hidden', () => {
        const counter = new StudyCounter(0);
        counter.input(5 * SECOND); // hidden
        counter.wake(600 * SECOND); // visible again

        expect(counter.take(605 * SECOND)?.activeMs).toBe(10 * SECOND);
    });

    it('keeps a report that could not be saved for the next one', () => {
        const counter = new StudyCounter(0);
        counter.setRated(2, 1);
        const failed = counter.take(10 * SECOND)!;
        counter.giveBack(failed);

        expect(counter.take(10 * SECOND)).toMatchObject({ activeMs: 10 * SECOND, items: 2, correct: 1 });
    });

    it('starts again after a reset', () => {
        const counter = new StudyCounter(0);
        counter.setRated(2, 2);
        counter.take(10 * SECOND);
        counter.reset(100 * SECOND);

        expect(counter.take(110 * SECOND)).toMatchObject({ activeMs: 10 * SECOND, items: 0, correct: 0 });
    });
});
