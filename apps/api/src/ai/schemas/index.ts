import { z } from 'zod/v4';
import type { TYPE_PROMPT } from '@/utils/prompt';
import { answerCheckSchema, boardSchema, explanationSchema, objectionSchema } from './whiteboard';

export * from './whiteboard';

/**
 * What a generation type must return. The shapes are the ones the prompts in `utils/prompt` ask for and the web
 * client reads: a bare array for cards and questions, an object for mind maps and Feynman. Unknown keys are kept
 * (`looseObject`), because dropping a field a richer model returned would be silent data loss.
 */
export interface StructuredSpec {
    name: string;
    root: 'array' | 'object';
    /** The whole reply. */
    schema: z.ZodType;
    /** For `root: 'array'`: one element, which the AI SDK needs to ask a provider for an array. */
    element?: z.ZodType;
}

const text = z.string();
const optionalText = z.string().default('');

const card = z.looseObject({ q: text, a: text, type: text });
// The web client keeps four options, so an answer outside them would be lost.
const question = z
    .looseObject({
        q: text,
        o: z.array(text).min(2).max(4),
        idx: z.number().int().min(0),
        type: text,
        hint: optionalText,
        explain: optionalText,
    })
    .refine(({ o, idx }) => idx < o.length, {
        path: ['idx'],
        message: 'must be the position of the correct option in "o", counting from 0',
    });
const nodeCards = z.looseObject({ nodeId: text, flashcards: z.array(card) });
const prompted = z.looseObject({ content: text });
const gap = z.looseObject({ word: text, suggestion: text });

const mindmap = z.looseObject({
    nodes: z.array(
        z.looseObject({
            id: text,
            position: z.looseObject({ x: z.number(), y: z.number() }),
            data: z.looseObject({ label: text, description: optionalText }),
        })
    ),
    edges: z.array(z.looseObject({ id: text, source: text, target: text })),
});

const feynmanQuestion = z.looseObject({
    questions: z.array(prompted),
    hints: z.array(text),
    detectedGaps: z.array(gap),
});

const feynmanReview = z.looseObject({
    scores: z.looseObject({
        overall: z.number(),
        clarity: z.number(),
        correctness: z.number(),
        simplicity: z.number(),
        structure: z.number(),
        analogyUse: z.number(),
    }),
    feedback: z.looseObject({ summary: text, strengths: z.array(text), improvements: z.array(text) }),
    improvedExplanation: text,
    stepByStep: z.array(text),
    hints: z.array(text),
    questions: z.array(prompted),
    detectedGaps: z.array(gap),
    glossary: z.array(z.looseObject({ term: text, simpleDefinition: text })),
    actionPlan: z.array(text),
});

const arrayOf = (name: string, element: z.ZodType): StructuredSpec => ({
    name,
    root: 'array',
    schema: z.array(element),
    element,
});
const objectOf = (name: string, schema: z.ZodType): StructuredSpec => ({ name, root: 'object', schema });

const SPECS: Partial<Record<TYPE_PROMPT, StructuredSpec>> = {
    FLASH_CARD: arrayOf('flashcards', card),
    QUIZ: arrayOf('quiz', question),
    MULTI_NODE_FLASHCARD: arrayOf('multi-node flashcards', nodeCards),
    MIND_MAP: objectOf('mind map', mindmap),
    FEYNMAN_QUESTION: objectOf('feynman questions', feynmanQuestion),
    FEYNMAN_REVIEW: objectOf('feynman review', feynmanReview),
    WHITEBOARD_BOARD: objectOf('whiteboard board', boardSchema),
    WHITEBOARD_ANSWER_CHECK: objectOf('whiteboard answer check', answerCheckSchema),
    WHITEBOARD_OBJECTION: objectOf('whiteboard objection', objectionSchema),
    WHITEBOARD_EXPLANATION: objectOf('whiteboard explanation check', explanationSchema),
};

/** The spec for a generation type, or `undefined` when its reply is plain text (the summary). */
export function structuredSpecFor(type: TYPE_PROMPT): StructuredSpec | undefined {
    return SPECS[type];
}
