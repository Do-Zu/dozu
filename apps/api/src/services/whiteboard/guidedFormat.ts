import { z } from 'zod/v4';

/**
 * The text a guided whiteboard session streams in one request (docs/whiteboard-guided-session.md, "How it works"):
 * JSON objects one after another, in this order:
 *
 *   1. one `final` object: the final question, its hidden answer, the lesson quote behind it, and the two decisions;
 *   2. any number of `step` objects, one per step, each complete in itself;
 *   3. one `end` object, so a reply that stops early can be told from one that is finished.
 *
 * The parser reads objects from the text wherever they stand, so line breaks, code fences and chatter around them do
 * not matter. The shapes below are what each object must be once read.
 */

const text = z.string();

export const guidedPartSchema = z.object({
    id: text,
    title: text,
    /** A few words under the title. */
    note: z.string().default(''),
    /** `lesson`: the lesson says it, and `at` and `quote` show where. `added`: the AI adds it. */
    source: z.enum(['lesson', 'added']),
    /** A video time such as `12:24`, or a PDF page such as `p. 4`. Empty for `added`. */
    at: z.string().default(''),
    /** The exact words of the lesson at `at`. Empty for `added`. */
    quote: z.string().default(''),
});

export const guidedChoiceSchema = z.object({
    text,
    /** Exactly one choice of a quiz is right. */
    right: z.boolean(),
    /** For a wrong choice: why it is wrong, written for the learner. For the right one: a short confirmation. */
    why: z.string().default(''),
});

export const guidedStepSchema = z.object({
    type: z.literal('step'),
    part: guidedPartSchema,
    /** Links between this step's part and parts of earlier steps. */
    links: z.array(z.object({ from: text, to: text, label: z.string().default('') })).default([]),
    /** What the tutor says about this step; it is read aloud. */
    explanation: text,
    quiz: z.object({ question: text, choices: z.array(guidedChoiceSchema) }),
});

export const guidedFinalSchema = z.object({
    type: z.literal('final'),
    /** The question the own-words box asks. */
    question: text,
    /** Hidden from the learner: the idea a right answer must contain, as one or two short points. */
    answerIdea: z.array(text),
    /** Hidden until the box is filled: the short text it then shows. */
    answerTitle: text,
    /** The place and the exact words of the lesson that make the answer true. */
    at: z.string().default(''),
    quote: z.string().default(''),
    /** `chat` when words would help more than a board. */
    better: z.enum(['board', 'chat']).default('board'),
    /** The passage depends on something shown on screen. */
    needsScreen: z.boolean().default(false),
});

export const guidedEndSchema = z.object({ type: z.literal('end') });

export const guidedItemSchema = z.discriminatedUnion('type', [guidedFinalSchema, guidedStepSchema, guidedEndSchema]);

export type GuidedPart = z.infer<typeof guidedPartSchema>;
export type GuidedChoice = z.infer<typeof guidedChoiceSchema>;
export type GuidedStep = z.infer<typeof guidedStepSchema>;
export type GuidedFinal = z.infer<typeof guidedFinalSchema>;
