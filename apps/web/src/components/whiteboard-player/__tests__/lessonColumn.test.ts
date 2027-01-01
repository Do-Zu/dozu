import { describe, expect, it } from 'vitest';
import { lessonColumn, START, type LessonColumn, type LessonColumnEvent } from '../lessonColumn';

const run = (...events: LessonColumnEvent[]): LessonColumn => events.reduce(lessonColumn, START);
const phase = (p: 'ready' | 'telling' | 'ended' | 'whole'): LessonColumnEvent => ({ type: 'phase', phase: p });

describe('the lesson column at the final picture', () => {
    it('is shown while the steps are told', () => {
        expect(run(phase('ready'), phase('telling'), phase('ended')).hidden).toBe(false);
    });

    it('folds away when the whole picture opens, and comes back with a step', () => {
        expect(run(phase('ended'), phase('whole')).hidden).toBe(true);
        expect(run(phase('ended'), phase('whole'), phase('telling')).hidden).toBe(false);
        expect(run(phase('whole'), phase('ready')).hidden).toBe(false);
    });

    it('stays hidden if the learner hid it, and stays shown if they opened it at the final picture', () => {
        expect(run({ type: 'toggle' }, phase('whole'), phase('telling')).hidden).toBe(true);
        expect(run(phase('whole'), { type: 'toggle' }, phase('telling')).hidden).toBe(false);
    });

    it('does not bring it back if the learner opened and hid it again themselves', () => {
        expect(run(phase('whole'), { type: 'toggle' }, { type: 'toggle' }, phase('telling')).hidden).toBe(true);
    });

    it('folds again the next time the whole picture opens', () => {
        expect(run(phase('whole'), phase('telling'), phase('whole')).hidden).toBe(true);
    });
});
