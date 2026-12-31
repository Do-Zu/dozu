/* eslint-disable no-undef */
import type { LessonUnit } from '@/services/chat/lessonSource';
import type { GuidedFinal, GuidedStep } from '../guidedFormat';
import { runGuidedSession, type GuidedEvent, type GuidedPrompts, type GuidedStreamer } from '../guidedSession';
import { createMemoryBudgetStore, createRequestBudget } from '../requestBudget';

const units: LessonUnit[] = [
    { start: 60, text: 'Water is unusual because its molecules form a hexagonal lattice when it gets cold.' },
    { start: 75, text: 'That lattice holds the molecules further apart than they are in liquid water.' },
    { start: 131, text: 'So water expands when it freezes, and ice is less dense than liquid water.' },
];
const context = { units, language: 'en' as const };

const final: GuidedFinal = {
    type: 'final',
    question: 'A bottle of water is put in a freezer. What happens to its volume as it freezes, and why?',
    answerIdea: ['Water expands when it freezes because the lattice holds molecules further apart'],
    answerTitle: 'Expands, lattice spacing',
    at: '02:11',
    quote: 'So water expands when it freezes, and ice is less dense than liquid water',
    better: 'board',
    needsScreen: false,
};

const choices = [
    { text: 'It holds the molecules in a fixed pattern', right: true, why: 'Yes.' },
    { text: 'It makes the molecules move faster', right: false, why: 'The lesson says nothing about speed.' },
    { text: 'It pulls the molecules into one lump', right: false, why: 'The lesson says they spread out.' },
];
const goodStep = (id: string, at: string, quote: string, over: Partial<GuidedStep> = {}): GuidedStep => ({
    type: 'step',
    part: { id, title: `Part ${id}`, note: '', source: 'lesson', at, quote },
    links: [],
    explanation: `When water gets cold, its molecules settle into a regular pattern. This is step ${id}, and it matters later.`,
    quiz: { question: 'What does the cold water do first?', choices },
    ...over,
});
const first = goodStep('lattice', '01:00', 'its molecules form a hexagonal lattice when it gets cold');
const second = goodStep('gap', '01:15', 'holds the molecules further apart', { links: [{ from: 'lattice', to: 'gap', label: 'so it' }] });
const leaking = goodStep('gap', '01:15', 'holds the molecules further apart', { explanation: 'So the water expands, lattice spacing and all, as it freezes and gets cold.' });

const prompts: GuidedPrompts = {
    system: 'SYSTEM',
    first: 'FIRST PROMPT',
    redo: ({ final: kept, steps, problems }) => `REDO final=${kept ? 'kept' : 'none'} steps=${steps.map(s => s.part.id).join(',')} problems=${problems.join(' | ')}`,
};

const text = (...objects: unknown[]) => objects.map(object => JSON.stringify(object)).join('\n');
const end = { type: 'end' };

/** A model that answers each request with the next script: an array of text chunks. */
function scripted(...replies: Array<string[] | Error>) {
    const calls: string[] = [];
    const streamer: GuidedStreamer = (prompt, options) => {
        calls.push(prompt);
        const reply = replies[Math.min(calls.length - 1, replies.length - 1)];
        return (async function* () {
            if (reply instanceof Error) throw reply;
            for (const chunk of reply) {
                if (options.signal?.aborted) return;
                yield chunk;
            }
        })();
    };
    return { calls, streamer };
}

async function collect(streamer: GuidedStreamer, over: { limit?: number; clock?: () => number } = {}) {
    const budget = createRequestBudget({ limit: over.limit ?? 10, store: createMemoryBudgetStore() });
    const events: GuidedEvent[] = [];
    for await (const event of runGuidedSession({ streamer, prompts, context, budget, now: over.clock })) events.push(event);
    return { events, budget, steps: events.filter((event): event is Extract<GuidedEvent, { type: 'step' }> => event.type === 'step') };
}
const done = (events: GuidedEvent[]) => events.find((event): event is Extract<GuidedEvent, { type: 'done' }> => event.type === 'done')!;

describe('a session that goes well', () => {
    it('gives the final object, each step and then done, with one request', async () => {
        const { streamer, calls } = scripted([text(final, first, second, end)]);
        const { events, budget } = await collect(streamer);

        expect(events.map(event => event.type)).toEqual(['final', 'step', 'step', 'done']);
        expect(calls).toEqual(['FIRST PROMPT']);
        expect(budget.used()).toBe(1);
        expect(done(events)).toMatchObject({ requests: 1, redo: false, stopped: undefined, steps: 2 });
    });

    it('gives the first step before the model has written the second', async () => {
        const seen: string[] = [];
        const streamer: GuidedStreamer = () =>
            (async function* () {
                seen.push('model writes the first step');
                yield text(final, first);
                seen.push('model writes the second step');
                yield text(second, end);
            })();
        const budget = createRequestBudget({ limit: 5, store: createMemoryBudgetStore() });
        for await (const event of runGuidedSession({ streamer, prompts, context, budget })) {
            if (event.type === 'step') seen.push(`step ${event.step.part.id} shown`);
        }
        expect(seen).toEqual(['model writes the first step', 'step lattice shown', 'model writes the second step', 'step gap shown']);
    });

    it('stamps each step with the time since the session began', async () => {
        let time = 1000;
        const clock = () => time;
        const streamer: GuidedStreamer = () =>
            (async function* () {
                time += 4000;
                yield text(final, first);
                time += 9000;
                yield text(second, end);
            })();
        const { steps, events } = await collect(streamer, { clock });
        expect(steps.map(step => step.elapsedMs)).toEqual([4000, 13000]);
        expect(events.find(event => event.type === 'final')).toMatchObject({ elapsedMs: 4000 });
    });

    it('relabels a part whose quote is not in the lesson', async () => {
        const invented = goodStep('lattice', '01:00', 'water is made of tiny hexagonal bricks');
        const { steps } = await collect(scripted([text(final, invented, end)]).streamer);
        expect(steps[0].step.part).toMatchObject({ source: 'added', at: '', quote: '' });
    });

    it('lets the model chat instead when it judges words would help more', async () => {
        const chat = { ...final, better: 'chat' };
        const { events, steps } = await collect(scripted([text(chat, end)]).streamer);
        expect(steps).toEqual([]);
        expect(done(events)).toMatchObject({ steps: 0, stopped: undefined, better: 'chat' });
    });
});

describe('a step that fails its checks', () => {
    it('is not shown; one request redoes the remaining steps given the good ones and the problems', async () => {
        const { streamer, calls } = scripted([text(final, first, leaking, end)], [text(second, end)]);
        const { events, budget } = await collect(streamer);

        expect(events.map(event => event.type)).toEqual(['final', 'step', 'step', 'done']);
        expect(calls).toHaveLength(2);
        expect(calls[1]).toMatch(/REDO final=kept steps=lattice problems=.*states the final answer/);
        expect(budget.used()).toBe(2);
        expect(done(events)).toMatchObject({ requests: 2, redo: true, stopped: undefined, steps: 2 });
        const redone = events.filter((event): event is Extract<GuidedEvent, { type: 'step' }> => event.type === 'step').map(event => event.redo);
        expect(redone).toEqual([false, true]);
    });

    it('stops with the finished steps when the redo fails too, and asks for nothing more', async () => {
        const { streamer, calls } = scripted([text(final, first, leaking, end)], [text(leaking, end)]);
        const { events, steps, budget } = await collect(streamer);

        expect(calls).toHaveLength(2);
        expect(budget.used()).toBe(2);
        expect(steps.map(step => step.step.part.id)).toEqual(['lattice']);
        expect(done(events)).toMatchObject({ steps: 1, redo: true, stopped: 'redo-failed' });
        expect(done(events).problems.join(' ')).toMatch(/states the final answer/);
    });

    it('is redone when the reply stopped in the middle of a step', async () => {
        const whole = text(final, first, second, end);
        const cut = whole.slice(0, whole.length - 60);
        const { streamer, calls } = scripted([cut], [text(second, end)]);
        const { events } = await collect(streamer);
        expect(calls).toHaveLength(2);
        expect(calls[1]).toMatch(/steps=lattice problems=.*stopped/i);
        expect(done(events)).toMatchObject({ steps: 2, redo: true, stopped: undefined });
    });

    it('is redone when the end object never came', async () => {
        const { streamer, calls } = scripted([text(final, first)], [text(second, end)]);
        const { events } = await collect(streamer);
        expect(calls).toHaveLength(2);
        expect(done(events)).toMatchObject({ steps: 2, redo: true });
    });

    it('is redone when an object of the reply is not what the format asks for', async () => {
        const broken = { ...second, quiz: { question: 'q', choices: 'none' } };
        const { streamer, calls } = scripted([text(final, first, broken, end)], [text(second, end)]);
        const { events } = await collect(streamer);
        expect(calls[1]).toMatch(/quiz\.choices/);
        expect(done(events)).toMatchObject({ steps: 2, redo: true });
    });

    it('keeps an id of a finished step out of the redo', async () => {
        const again = goodStep('lattice', '01:15', 'holds the molecules further apart');
        const { streamer } = scripted([text(final, first, leaking, end)], [text(again, end)]);
        const { events } = await collect(streamer);
        expect(done(events)).toMatchObject({ steps: 1, stopped: 'redo-failed' });
        expect(done(events).problems.join(' ')).toMatch(/same id "lattice"/);
    });

    it('ignores a final object that the redo repeats when the first one was good', async () => {
        const { streamer } = scripted([text(final, first, leaking, end)], [text(final, second, end)]);
        const { events } = await collect(streamer);
        expect(events.filter(event => event.type === 'final')).toHaveLength(1);
        expect(done(events)).toMatchObject({ steps: 2, stopped: undefined });
    });
});

describe('a final object that fails its checks', () => {
    it('is not shown; the redo writes it again, with no steps kept', async () => {
        const bad = { ...final, quote: 'water is made of tiny bricks' };
        const { streamer, calls } = scripted([text(bad, first, end)], [text(final, first, second, end)]);
        const { events } = await collect(streamer);
        expect(calls[1]).toMatch(/REDO final=none steps= problems=.*not in the lesson/);
        expect(events.map(event => event.type)).toEqual(['final', 'step', 'step', 'done']);
    });

    it('stops with nothing when the redo is bad too', async () => {
        const bad = { ...final, quote: 'water is made of tiny bricks' };
        const { streamer } = scripted([text(bad, end)], [text(bad, end)]);
        const { events } = await collect(streamer);
        expect(events.map(event => event.type)).toEqual(['done']);
        expect(done(events)).toMatchObject({ steps: 0, stopped: 'redo-failed' });
    });

    it('is a problem when a step comes before the final object', async () => {
        const { streamer, calls } = scripted([text(first, final, end)], [text(final, first, end)]);
        const { events } = await collect(streamer);
        expect(calls[1]).toMatch(/begin with the final object/i);
        expect(done(events)).toMatchObject({ steps: 1, redo: true });
    });

    it('is a problem when the model ends with no step at all', async () => {
        const { streamer } = scripted([text(final, end)], [text(first, end)]);
        const { events } = await collect(streamer);
        expect(done(events)).toMatchObject({ steps: 1, redo: true });
    });
});

describe('the provider and the budget', () => {
    it('stops at once when the provider fails, keeping what was shown, with no redo', async () => {
        const calls: string[] = [];
        const failing: GuidedStreamer = prompt => {
            calls.push(prompt);
            return (async function* () {
                yield text(final, first);
                throw new Error('429 quota exceeded');
            })();
        };
        const { events, budget } = await collect(failing);
        expect(calls).toHaveLength(1);
        expect(budget.used()).toBe(1);
        expect(done(events)).toMatchObject({ stopped: 'provider', steps: 1 });
        expect(done(events).problems.join(' ')).toMatch(/quota/);
    });

    it('refuses to ask when the budget is spent', async () => {
        const { streamer, calls } = scripted([text(final, first, end)]);
        const budget = createRequestBudget({ limit: 1, store: createMemoryBudgetStore() });
        budget.take('earlier');
        const events: GuidedEvent[] = [];
        for await (const event of runGuidedSession({ streamer, prompts, context, budget })) events.push(event);
        expect(calls).toEqual([]);
        expect(done(events)).toMatchObject({ stopped: 'budget', requests: 0, steps: 0 });
    });

    it('does not make the redo when the budget has one request left for it that is gone', async () => {
        const { streamer, calls } = scripted([text(final, first, leaking, end)], [text(second, end)]);
        const { events } = await collect(streamer, { limit: 1 });
        expect(calls).toHaveLength(1);
        expect(done(events)).toMatchObject({ steps: 1, stopped: 'budget', redo: false });
    });
});
