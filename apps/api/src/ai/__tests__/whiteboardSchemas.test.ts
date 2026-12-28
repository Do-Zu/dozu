/* eslint-disable no-undef */
import { structuredSpecFor } from '../schemas';
import type { TYPE_PROMPT } from '@/utils/prompt';

/** The formats of the whiteboard (docs/lesson-whiteboard.md, "Board format", "Answer check" and "Explanation check"). */
const board = {
    shape: 'map',
    question: 'The Driver asks for resources. What does the Cluster Manager do next?',
    parts: [
        {
            id: 'driver',
            title: 'Driver',
            note: 'asks for resources',
            source: 'lesson',
            at: '12:24',
            quote: 'The driver talks to the cluster manager and asks for resources',
        },
        { id: 'slot', title: '?', source: 'lesson', at: '12:38', quote: 'launches executors on the worker nodes' },
        { id: 'exec', title: 'Executors', source: 'added' },
    ],
    links: [
        { from: 'driver', to: 'slot', label: 'then it' },
        { from: 'slot', to: 'exec', label: 'so these run' },
    ],
    slotPartId: 'slot',
    answerIdea: ['The Cluster Manager starts the Executors on the worker nodes'],
    answerTitle: 'Launches Executors',
    explain: {
        question: 'The Cluster Manager goes down after the Executors start. Do they still get tasks?',
        keyPoints: ['Yes, the Driver sends the tasks', 'The Executors were already launched'],
        modelAnswer: 'Yes. The Driver sends the tasks.',
    },
    card: { front: 'What does the Cluster Manager do?', back: 'It launches Executors.' },
    better: 'board',
    needsScreen: false,
};

const spec = (type: TYPE_PROMPT) => structuredSpecFor(type)!;

describe('board format', () => {
    it('reads the board of the specification', () => {
        expect(spec('WHITEBOARD_BOARD').root).toBe('object');
        expect(spec('WHITEBOARD_BOARD').schema.safeParse(board).success).toBe(true);
    });

    it('lets a part leave out its note, time and quote', () => {
        const parsed = spec('WHITEBOARD_BOARD').schema.parse(board) as { parts: Array<Record<string, unknown>> };

        expect(parsed.parts[2]).toMatchObject({ id: 'exec', note: '', at: '', quote: '' });
    });

    it.each([
        ['an unknown shape', { ...board, shape: 'cloud' }],
        ['a part from neither the lesson nor the AI', { ...board, parts: [{ ...board.parts[0], source: 'web' }] }],
        ['no hidden idea', { ...board, answerIdea: undefined }],
        ['no text for the box', { ...board, answerTitle: undefined }],
        ['no explain-back question', { ...board, explain: { keyPoints: [], modelAnswer: '' } }],
        ['no review card', { ...board, card: undefined }],
        ['a verdict that is not board or chat', { ...board, better: 'both' }],
    ])('refuses %s', (_name, value) => {
        expect(spec('WHITEBOARD_BOARD').schema.safeParse(value).success).toBe(false);
    });
});

describe('answer check format', () => {
    it('reads the three verdicts', () => {
        for (const verdict of ['right', 'partly', 'not_yet']) {
            expect(spec('WHITEBOARD_ANSWER_CHECK').root).toBe('object');
            expect(spec('WHITEBOARD_ANSWER_CHECK').schema.safeParse({ verdict, reply: 'Look at [12:24].' }).success).toBe(true);
        }
    });

    it.each([
        ['an unknown verdict', { verdict: 'almost', reply: 'x' }],
        ['no reply', { verdict: 'right' }],
    ])('refuses %s', (_name, value) => {
        expect(spec('WHITEBOARD_ANSWER_CHECK').schema.safeParse(value).success).toBe(false);
    });
});

describe('objection format', () => {
    const objection = { verdict: 'supported', reply: 'The lesson says so.', quote: 'the driver', at: '12:24', correction: '' };

    it('reads the three verdicts', () => {
        for (const verdict of ['supported', 'too_simple', 'wrong']) {
            expect(spec('WHITEBOARD_OBJECTION').schema.safeParse({ ...objection, verdict }).success).toBe(true);
        }
        expect(spec('WHITEBOARD_OBJECTION').schema.safeParse({ ...objection, verdict: 'maybe' }).success).toBe(false);
    });

    it('lets a verdict leave out the quote and the correction', () => {
        const parsed = spec('WHITEBOARD_OBJECTION').schema.parse({ verdict: 'wrong', reply: 'You are right.' });

        expect(parsed).toMatchObject({ quote: '', at: '', correction: '' });
    });
});

describe('explanation check format', () => {
    const check = {
        points: [
            { point: 1, status: 'present' },
            { point: 2, status: 'missing' },
        ],
        outcome: 'one_gap',
        reply: 'You have the Driver. What had the Cluster Manager already done?',
    };

    it('reads the check of the specification', () => {
        expect(spec('WHITEBOARD_EXPLANATION').schema.safeParse(check).success).toBe(true);
    });

    it.each(['present', 'missing', 'wrong', 'unsure'])('reads the status %s', status => {
        const points = [{ point: 1, status }];
        expect(spec('WHITEBOARD_EXPLANATION').schema.safeParse({ ...check, points }).success).toBe(true);
    });

    it.each(['complete', 'one_gap', 'wrong', 'too_vague', 'shown'])('reads the outcome %s', outcome => {
        expect(spec('WHITEBOARD_EXPLANATION').schema.safeParse({ ...check, outcome }).success).toBe(true);
    });

    it('refuses a status or an outcome it does not know', () => {
        const unknownStatus = { ...check, points: [{ point: 1, status: 'maybe' }] };
        expect(spec('WHITEBOARD_EXPLANATION').schema.safeParse(unknownStatus).success).toBe(false);
        expect(spec('WHITEBOARD_EXPLANATION').schema.safeParse({ ...check, outcome: 'done' }).success).toBe(false);
    });
});

describe('streamed answer', () => {
    it('is plain text with marks, so it has no format to validate', () => {
        expect(structuredSpecFor('WHITEBOARD_ANSWER')).toBeUndefined();
    });
});
