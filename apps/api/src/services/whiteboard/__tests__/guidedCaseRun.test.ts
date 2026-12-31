/* eslint-disable no-undef */
import { recordGuidedCase, type GuidedCase } from '../guidedCaseRun';
import type { GuidedStreamer } from '../guidedSession';
import { createMemoryBudgetStore, createRequestBudget } from '../requestBudget';

const lesson: GuidedCase = {
    id: 'x01',
    lang: 'en',
    format: 'video',
    kind: 'Why it works',
    lesson: 'Ice',
    passage: '[01:00] water forms a hexagonal lattice when it gets cold\n[01:15] the lattice holds the molecules further apart\n[02:11] so water expands when it freezes and ice floats',
};

const final = {
    type: 'final',
    question: 'What happens to the volume of water as it freezes, and why?',
    answerIdea: ['It expands because the lattice holds molecules further apart'],
    answerTitle: 'Expands, lattice spacing',
    at: '02:11',
    quote: 'so water expands when it freezes and ice floats',
};
const step = {
    type: 'step',
    part: { id: 'lattice', title: 'Lattice', note: '', source: 'lesson', at: '01:00', quote: 'water forms a hexagonal lattice when it gets cold' },
    links: [],
    explanation: 'When water gets cold, its molecules settle into a regular pattern that repeats everywhere in the ice.',
    quiz: {
        question: 'What does cold water do first?',
        choices: [
            { text: 'It settles into a pattern', right: true, why: 'Yes.' },
            { text: 'It starts moving faster', right: false, why: 'The lesson says nothing of speed.' },
            { text: 'It turns into one lump', right: false, why: 'The lesson says a pattern forms.' },
        ],
    },
};

describe('recording a case', () => {
    it('records the final object, the steps with their times, each request with its text and the way it ended', async () => {
        let time = 0;
        const streamer: GuidedStreamer = () =>
            (async function* () {
                time += 3000;
                yield JSON.stringify(final) + '\n';
                time += 2000;
                yield JSON.stringify(step) + '\n' + JSON.stringify({ type: 'end' });
            })();
        const budget = createRequestBudget({ limit: 5, store: createMemoryBudgetStore() });
        const record = await recordGuidedCase({ case: lesson, streamer, budget, now: () => time });

        expect(record.id).toBe('x01');
        expect(record.final?.answerTitle).toBe('Expands, lattice spacing');
        expect(record.steps).toHaveLength(1);
        expect(record.steps[0]).toMatchObject({ elapsedMs: 5000, redo: false });
        expect(record.requests).toHaveLength(1);
        expect(record.requests[0].text).toContain('"type":"end"');
        expect(record.requests[0]).toMatchObject({ firstChunkMs: 3000, totalMs: 5000 });
        expect(record.done).toMatchObject({ steps: 1, requests: 1, redo: false });
        expect(record.stats).toMatchObject({ steps: 1, requests: 1, redo: false, firstStepMs: 5000, explanationWords: [17] });
    });

    it('records a provider failure instead of throwing', async () => {
        const streamer: GuidedStreamer = () => ({
            [Symbol.asyncIterator]: () => ({
                next: () => Promise.reject(new Error('402 quota exceeded')),
            }),
        });
        const budget = createRequestBudget({ limit: 5, store: createMemoryBudgetStore() });
        const record = await recordGuidedCase({ case: lesson, streamer, budget });
        expect(record.done).toMatchObject({ stopped: 'provider', steps: 0 });
        expect(record.requests[0].error).toMatch(/quota/);
    });
});
