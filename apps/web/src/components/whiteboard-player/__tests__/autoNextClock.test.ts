import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTO_NEXT_MS, QUESTION_HOLD_MS } from '../autoNext';
import { createAutoNextClock, type AutoNextView } from '../autoNextClock';

/** The timer behind the countdown: fake time, so that each second is exact. */

const setup = (options: { tickMs?: number } = {}) => {
    const go = vi.fn();
    const views: AutoNextView[] = [];
    const clock = createAutoNextClock({ onGo: go, onChange: (v) => views.push(v), ...options });
    const last = () => views[views.length - 1];
    return { clock, go, views, last };
};
const free = { held: false, key: 'a' };

beforeEach(() => {
    vi.useFakeTimers();
});
afterEach(() => {
    vi.useRealTimers();
});

describe('the countdown', () => {
    it('goes on after 5 seconds, once', () => {
        const { clock, go, last } = setup();
        clock.update({ stage: 'count', ...free });
        expect(last().stage).toBe('count');
        vi.advanceTimersByTime(AUTO_NEXT_MS - 1);
        expect(go).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(go).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(60_000);
        expect(go).toHaveBeenCalledTimes(1);
    });

    it('does not start again when the same thing is said again (a re-render, a new timeline)', () => {
        const { clock, go, last } = setup();
        clock.update({ stage: 'count', ...free });
        const run = last().run;
        vi.advanceTimersByTime(3000);
        clock.update({ stage: 'count', ...free });
        clock.update({ stage: 'count', ...free });
        expect(last().run).toBe(run);
        vi.advanceTimersByTime(1999);
        expect(go).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(go).toHaveBeenCalledTimes(1);
    });

    it('is not started again by what it started: after it went on, the same step does not count again', () => {
        const { clock, go } = setup();
        clock.update({ stage: 'count', ...free });
        vi.advanceTimersByTime(AUTO_NEXT_MS);
        clock.update({ stage: 'count', ...free });
        vi.advanceTimersByTime(AUTO_NEXT_MS * 3);
        expect(go).toHaveBeenCalledTimes(1);
    });

    it('starts over for the end of another step', () => {
        const { clock, go } = setup();
        clock.update({ stage: 'count', ...free });
        vi.advanceTimersByTime(AUTO_NEXT_MS);
        clock.update({ stage: 'count', held: false, key: 'b' });
        vi.advanceTimersByTime(AUTO_NEXT_MS);
        expect(go).toHaveBeenCalledTimes(2);
    });

    it('is cleared when the learner stays or the step goes on by other means (off)', () => {
        const { clock, go, last } = setup();
        clock.update({ stage: 'count', ...free });
        vi.advanceTimersByTime(2000);
        clock.update({ stage: 'off', ...free });
        expect(last().stage).toBe('off');
        vi.advanceTimersByTime(60_000);
        expect(go).not.toHaveBeenCalled();
    });

    it('does not come back for the same step after it was switched off', () => {
        const { clock, go } = setup();
        clock.update({ stage: 'count', ...free });
        clock.update({ stage: 'off', ...free });
        // the learner stayed: the decision is off until a step is told again, and the timeline may be new meanwhile
        clock.update({ stage: 'off', ...free });
        vi.advanceTimersByTime(60_000);
        expect(go).not.toHaveBeenCalled();
    });

    it('Next pressed at 4.99 seconds does not skip a step: cancel is enough, before anything re-renders', () => {
        const { clock, go } = setup();
        clock.update({ stage: 'count', ...free });
        vi.advanceTimersByTime(4990);
        clock.cancel();
        vi.advanceTimersByTime(1000);
        expect(go).not.toHaveBeenCalled();
        // the same key said again by a render that has not caught up is not a new countdown either
        clock.update({ stage: 'count', ...free });
        vi.advanceTimersByTime(AUTO_NEXT_MS);
        expect(go).not.toHaveBeenCalled();
    });

    it('is cleared when the player goes away', () => {
        const { clock, go } = setup();
        clock.update({ stage: 'count', ...free });
        clock.dispose();
        vi.advanceTimersByTime(60_000);
        expect(go).not.toHaveBeenCalled();
    });
});

describe('the wait for a question that may still come', () => {
    it('is quiet for 15 seconds, and then the 5 seconds start anyway', () => {
        const { clock, go, last } = setup();
        clock.update({ stage: 'hold', ...free });
        expect(last().stage).toBe('hold');
        vi.advanceTimersByTime(QUESTION_HOLD_MS - 1);
        expect(last().stage).toBe('hold');
        expect(go).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(last().stage).toBe('count');
        vi.advanceTimersByTime(AUTO_NEXT_MS - 1);
        expect(go).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(go).toHaveBeenCalledTimes(1);
    });

    it('goes on to the 5 seconds when the question is known not to come (and they start then)', () => {
        const { clock, go, last } = setup();
        clock.update({ stage: 'hold', ...free });
        vi.advanceTimersByTime(4000);
        clock.update({ stage: 'count', ...free });
        expect(last().stage).toBe('count');
        vi.advanceTimersByTime(AUTO_NEXT_MS - 1);
        expect(go).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(go).toHaveBeenCalledTimes(1);
    });

    it('is gone, with nothing going on, when the question arrives (off)', () => {
        const { clock, go, last } = setup();
        clock.update({ stage: 'hold', ...free });
        vi.advanceTimersByTime(9000);
        clock.update({ stage: 'off', ...free });
        expect(last().stage).toBe('off');
        vi.advanceTimersByTime(60_000);
        expect(go).not.toHaveBeenCalled();
    });

    it('is gone when the question arrives during the 5 seconds as well', () => {
        const { clock, go } = setup();
        clock.update({ stage: 'hold', ...free });
        vi.advanceTimersByTime(QUESTION_HOLD_MS + 2000);
        clock.update({ stage: 'off', ...free });
        vi.advanceTimersByTime(60_000);
        expect(go).not.toHaveBeenCalled();
    });

    it('does not start a second hold when the decision goes back to hold after the 15 seconds', () => {
        const { clock, go, last } = setup();
        clock.update({ stage: 'hold', ...free });
        vi.advanceTimersByTime(QUESTION_HOLD_MS);
        clock.update({ stage: 'hold', ...free });
        expect(last().stage).toBe('count');
        vi.advanceTimersByTime(AUTO_NEXT_MS);
        expect(go).toHaveBeenCalledTimes(1);
    });
});

describe('held: a popup is open, or the page is hidden', () => {
    it('stops the 5 seconds, and starts them again, whole, when it is let go', () => {
        const { clock, go, last } = setup();
        clock.update({ stage: 'count', ...free });
        const first = last().run;
        vi.advanceTimersByTime(4000);
        clock.update({ stage: 'count', held: true, key: 'a' });
        vi.advanceTimersByTime(60_000);
        expect(go).not.toHaveBeenCalled();
        clock.update({ stage: 'count', held: false, key: 'a' });
        expect(last().run).toBe(first + 1);
        vi.advanceTimersByTime(AUTO_NEXT_MS - 1);
        expect(go).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(go).toHaveBeenCalledTimes(1);
    });

    it('stops the wait for a question too, and keeps what was waited', () => {
        const { clock, go, last } = setup();
        clock.update({ stage: 'hold', ...free });
        vi.advanceTimersByTime(10_000);
        clock.update({ stage: 'hold', held: true, key: 'a' });
        vi.advanceTimersByTime(60_000);
        expect(last().stage).toBe('hold');
        clock.update({ stage: 'hold', held: false, key: 'a' });
        vi.advanceTimersByTime(4999);
        expect(last().stage).toBe('hold');
        vi.advanceTimersByTime(1);
        expect(last().stage).toBe('count');
        vi.advanceTimersByTime(AUTO_NEXT_MS);
        expect(go).toHaveBeenCalledTimes(1);
    });

    it('is no reason to go on: a step that was held and then stayed at does not go on when let go', () => {
        const { clock, go } = setup();
        clock.update({ stage: 'count', held: true, key: 'a' });
        clock.update({ stage: 'off', held: true, key: 'a' });
        clock.update({ stage: 'off', held: false, key: 'a' });
        vi.advanceTimersByTime(60_000);
        expect(go).not.toHaveBeenCalled();
    });
});

describe('the seconds left, for a learner who asked for less motion', () => {
    it('are told once a second, from 5 to 1, when asked for', () => {
        const { clock, last, views } = setup({ tickMs: 1000 });
        clock.update({ stage: 'count', ...free });
        expect(last().left).toBe(5);
        const seen = new Set(views.map((v) => v.left));
        vi.advanceTimersByTime(1000);
        expect(last().left).toBe(4);
        vi.advanceTimersByTime(3000);
        expect(last().left).toBe(1);
        expect(seen.has(5)).toBe(true);
    });

    it('are not told when not asked for (no re-render once a second)', () => {
        const { clock, views } = setup();
        clock.update({ stage: 'count', ...free });
        const before = views.length;
        vi.advanceTimersByTime(4000);
        expect(views.length).toBe(before);
    });
});
