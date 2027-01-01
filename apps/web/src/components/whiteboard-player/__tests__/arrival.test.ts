import { describe, expect, it } from 'vitest';
import { lostNoteKey, trackSteps, USUAL_SENTENCES, type Arrival } from '../arrival';
import { makeTimeline } from '../engine';

const sentence = (say: string) => ({ say, source: 'added' as const, at: '', moves: [] });
const session = { title: 't', steps: [{ name: 'One', sentences: [sentence('a b'), sentence('c')] }, { name: 'Two', sentences: [sentence('d')] }] };

describe('the steps of the track of a session that arrives', () => {
    const plan = ['One', 'Two', 'Three', 'Four'];
    const arriving: Arrival = { status: 'arriving', plan };

    it('lists the steps there are, as they were', () => {
        expect(trackSteps(makeTimeline(session), ['One', 'Two'])).toEqual([
            { name: 'One', count: 2, ready: true },
            { name: 'Two', count: 1, ready: true },
        ]);
    });

    it('adds the planned steps that are not there yet, which cannot be opened, while more may come', () => {
        expect(trackSteps(makeTimeline(session, true), ['One', 'Two'], arriving)).toEqual([
            { name: 'One', count: 2, ready: true },
            { name: 'Two', count: 1, ready: true },
            { name: 'Three', count: USUAL_SENTENCES, ready: false },
            { name: 'Four', count: USUAL_SENTENCES, ready: false },
        ]);
    });

    it('shows only the steps there are when the session is complete or the connection was lost', () => {
        for (const status of ['complete', 'lost'] as const) expect(trackSteps(makeTimeline(session), ['One', 'Two'], { status, plan }).every((s) => s.ready)).toBe(true);
        expect(trackSteps(makeTimeline(session), ['One', 'Two'], { status: 'lost', plan })).toHaveLength(2);
    });

    it('has no planned steps before the plan is known, and none beyond the plan', () => {
        expect(trackSteps(makeTimeline({ title: 't', steps: [] }, true), [], { status: 'arriving', plan: [] })).toEqual([]);
        expect(trackSteps(makeTimeline(session, true), ['One', 'Two'], { status: 'arriving', plan: ['One'] })).toHaveLength(2);
    });
});

describe('what the player says when the session stopped before its end', () => {
    it('says the provider stopped for a lost connection or a provider that stopped, and when the reason is not known', () => {
        expect(lostNoteKey({ status: 'lost', plan: [] })).toBe('lost');
        expect(lostNoteKey({ status: 'lost', plan: [], lostBecause: 'provider' })).toBe('lost');
    });

    it('says the rest did not pass the checks when the provider did answer', () => {
        expect(lostNoteKey({ status: 'lost', plan: [], lostBecause: 'checks' })).toBe('lostChecks');
    });
});
