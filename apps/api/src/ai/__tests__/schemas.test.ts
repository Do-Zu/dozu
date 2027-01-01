/* eslint-disable no-undef */
import { structuredSpecFor } from '../schemas';

/** The shapes the prompts in utils/prompt ask for, and the web client reads. Do not loosen them without the client. */
const card = { q: 'What is X?', a: 'Y', type: 'term' };

describe('structured output specs per prompt type', () => {
    it('reads flashcards as a bare array of { q, a, type }', () => {
        const spec = structuredSpecFor('FLASH_CARD')!;

        expect(spec.root).toBe('array');
        expect(spec.schema.safeParse([card]).success).toBe(true);
        expect(spec.schema.safeParse({ data: [card] }).success).toBe(false);
        expect(spec.schema.safeParse([{ q: 'only a question' }]).success).toBe(false);
    });

    it('reads quizzes as a bare array with options, the index of the answer, a hint and an explanation', () => {
        const spec = structuredSpecFor('QUIZ')!;
        const question = { q: 'Q?', o: ['a', 'b', 'c', 'd'], idx: 2, type: 'MULTIPLE CHOICE', hint: 'h', explain: 'e' };

        expect(spec.root).toBe('array');
        expect(spec.schema.safeParse([question]).success).toBe(true);
        expect(spec.schema.safeParse([{ ...question, idx: 'two' }]).success).toBe(false);
        // A local model that forgets the hint or the explanation still gives a usable question.
        expect(spec.schema.safeParse([{ q: 'Q?', o: ['a', 'b'], idx: 0, type: 't' }]).success).toBe(true);
    });

    it('refuses a quiz question whose answer is not one of its options, or that has more than four', () => {
        const spec = structuredSpecFor('QUIZ')!;
        const question = { q: 'Q?', o: ['a', 'b', 'c', 'd'], idx: 3, type: 'MULTIPLE CHOICE' };
        const accepts = (patch: object) => spec.schema.safeParse([{ ...question, ...patch }]).success;

        expect(accepts({})).toBe(true);
        expect(accepts({ o: ['True', 'False'], idx: 1 })).toBe(true);
        expect(accepts({ idx: 4 })).toBe(false);
        expect(accepts({ idx: 9 })).toBe(false);
        expect(accepts({ o: ['True', 'False'], idx: 2 })).toBe(false);
        expect(accepts({ o: ['a', 'b', 'c', 'd', 'e'], idx: 4 })).toBe(false);
        expect(accepts({ o: ['a', 'b', 'c', 'd', 'e'], idx: 0 })).toBe(false);
        // A provider that takes one question at a time is checked by the same rules.
        expect(spec.element!.safeParse({ ...question, idx: 9 }).success).toBe(false);
    });

    it('reads multi-node flashcards as an array of { nodeId, flashcards }', () => {
        const spec = structuredSpecFor('MULTI_NODE_FLASHCARD')!;

        expect(spec.schema.safeParse([{ nodeId: 'n1', flashcards: [card] }]).success).toBe(true);
        expect(spec.schema.safeParse([{ nodeId: 'n1' }]).success).toBe(false);
    });

    it('reads a mind map as { nodes, edges } and allows the empty descriptions of an abstract map', () => {
        const spec = structuredSpecFor('MIND_MAP')!;
        const map = {
            nodes: [
                {
                    id: '1',
                    position: { x: 0, y: 0 },
                    data: { label: 'Root', description: '', isRoot: true, color: '' },
                },
            ],
            edges: [{ id: 'e1', source: '1', target: '2', data: { color: '#ef4444' } }],
        };

        expect(spec.root).toBe('object');
        expect(spec.schema.safeParse(map).success).toBe(true);
        expect(spec.schema.safeParse({ nodes: map.nodes }).success).toBe(false);
    });

    it('keeps keys it does not know about, so a richer reply is not stripped', () => {
        const parsed = structuredSpecFor('MIND_MAP')!.schema.safeParse({
            nodes: [{ id: '1', position: { x: 1, y: 2 }, data: { label: 'L', roadmapOrder: 3 } }],
            edges: [],
        });

        expect(
            parsed.success &&
                (parsed.data as { nodes: Array<{ data: { roadmapOrder?: number } }> }).nodes[0].data.roadmapOrder
        ).toBe(3);
    });

    it('reads the Feynman question and review objects', () => {
        const question = {
            questions: [{ content: 'Why?' }],
            hints: ['h'],
            detectedGaps: [{ word: 'w', suggestion: 's' }],
        };
        const review = {
            scores: { overall: 1, clarity: 1, correctness: 1, simplicity: 1, structure: 1, analogyUse: 1 },
            feedback: { summary: 's', strengths: ['a'], improvements: ['b'] },
            improvedExplanation: 'x',
            stepByStep: ['1'],
            hints: ['h'],
            questions: [{ content: 'Q' }],
            detectedGaps: [],
            glossary: [{ term: 't', simpleDefinition: 'd' }],
            actionPlan: ['go'],
        };

        expect(structuredSpecFor('FEYNMAN_QUESTION')!.schema.safeParse(question).success).toBe(true);
        expect(structuredSpecFor('FEYNMAN_REVIEW')!.schema.safeParse(review).success).toBe(true);
        expect(structuredSpecFor('FEYNMAN_REVIEW')!.schema.safeParse({ scores: {} }).success).toBe(false);
    });

    it('has no schema for the summary, which is plain text', () => {
        expect(structuredSpecFor('SHORT_SUMMARY')).toBeUndefined();
    });
});
