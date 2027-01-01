import { z } from 'zod/v4';

/**
 * The text of an explaining session (docs/whiteboard-explain-test.md, "What the AI writes"): JSON objects one after
 * another, in this order:
 *
 *   1. `plan`: the title, the steps (a name and what the board looks like at its end), the one sentence that answers what
 *      confuses the learner and the step that says it, the things the learner may not have in mind and the step that
 *      introduces each, the new case the final question will use, the real things worth a picture, and whether words alone
 *      would help more than a board;
 *   2. `step`, one for each name in the plan: its sentences (each with its words, its source and one move; a picture
 *      request is part of the picture move);
 *   3. `final`: the own-words question, its hidden answer and the lesson quote behind it;
 *   4. `end`.
 *
 * The shapes below are what each object must be once read. Whether they make sense together is for `checks.ts`.
 * The same format the test of the explanations used (docs/whiteboard-explain-test.md).
 */

const text = z.string();
/** A field the model may leave out or write as null. */
const optionalText = z.preprocess(value => value ?? '', z.string());

export const SHAPES = ['box', 'circle', 'oval', 'diamond', 'cylinder', 'cloud', 'person', 'document', 'icon'] as const;
export const WRITE_KINDS = ['words', 'numbers', 'formula'] as const;
export const PICTURE_KINDS = ['photo', 'map', 'artwork', 'diagram'] as const;
export const MOVE_TYPES = ['place', 'connect', 'send', 'search', 'keep', 'compare', 'write', 'mark', 'picture'] as const;

export const placeMoveSchema = z.object({
    type: z.literal('place'),
    /** A new id for the thing. */
    id: text,
    /** One of `SHAPES`. A shape that is not one is drawn as a box (`repairStep`), so any text is read. */
    shape: text,
    /** The name of the icon, when the shape is `icon`. */
    icon: optionalText,
    name: text,
});

export const connectMoveSchema = z.object({
    type: z.literal('connect'),
    from: text,
    to: text,
    label: text,
    /** The whole short statement the arrow makes, from its first end to its second ("the stakes catch the ships"). For the AI to think with: the learner never sees it. */
    reads: text,
});

export const sendMoveSchema = z.object({ type: z.literal('send'), from: text, to: text, what: text });

export const searchMoveSchema = z.object({
    type: z.literal('search'),
    /** The things looked through, in order. */
    through: z.array(text),
    /** The one that fits; empty when none does. */
    found: optionalText,
});

export const keepMoveSchema = z.object({ type: z.literal('keep'), stay: z.array(text), go: z.array(text) });

export const compareMoveSchema = z.object({
    type: z.literal('compare'),
    a: text,
    b: text,
    /** The one point they are compared on. */
    on: text,
    aShows: text,
    bShows: text,
});

export const writeMoveSchema = z.object({
    type: z.literal('write'),
    /** A new id for the written text. */
    id: text,
    text,
    as: z.enum(WRITE_KINDS),
});

export const markMoveSchema = z.object({ type: z.literal('mark'), id: text, words: text });

/** A request for a real picture: two to five search words, what it must show, and which kind it is. */
export const pictureRequestSchema = z.object({
    /** Two to five search words. */
    words: z.array(text),
    /** What the picture must show. */
    shows: text,
    kind: z.enum(PICTURE_KINDS),
});

/** The picture move holds its own request, so a request without a move cannot happen. */
export const pictureMoveSchema = z.object({ type: z.literal('picture'), of: text, ...pictureRequestSchema.shape });

export const moveSchema = z.discriminatedUnion('type', [
    placeMoveSchema,
    connectMoveSchema,
    sendMoveSchema,
    searchMoveSchema,
    keepMoveSchema,
    compareMoveSchema,
    writeMoveSchema,
    markMoveSchema,
    pictureMoveSchema,
]);

export const sentenceSchema = z.object({
    /** The words to say. */
    say: text,
    /** `lesson`: the lesson says it, and `at` and `quote` show where. `added`: the AI adds it. */
    source: z.enum(['lesson', 'added']),
    /** A video time such as `12:24`, or a PDF page such as `p. 4`. Empty for `added`. */
    at: optionalText,
    /** The exact words of the lesson at `at`. Empty for `added`. */
    quote: optionalText,
    move: moveSchema,
});

export const planStepSchema = z.object({
    name: text,
    /** A few words on what the board looks like at the end of the step: a picture, not a list. */
    board: optionalText,
});

/** The one sentence that answers what confuses the learner, and the step that says it (the first step is 1). */
export const reasonSchema = z.object({ say: text, step: z.number().int() });

/** A thing or word the explanation needs that the learner may not have in mind: what it is, and the step that introduces it. */
export const introduceSchema = z.object({
    /** The word as it will be said in the sentences: one to three words, no article. */
    word: text,
    /** A few words saying what it is. */
    is: text,
    step: z.number().int(),
});

/** The new case the final question will use, and what is different in it from everything the steps will tell. */
export const endingSchema = z.object({ case: text, differs: text });

/** A real thing worth a picture, and the step whose sentence shows it. */
export const plannedPictureSchema = z.object({ of: text, step: z.number().int() });

export const planSchema = z.object({
    type: z.literal('plan'),
    title: text,
    /** The steps, in order. */
    steps: z.array(planStepSchema),
    /** What the learner needs said: the answer to their confusion, the things to introduce, the ending, the pictures. All of them are for the AI to think with before it writes a step; the learner never sees them. */
    reason: reasonSchema.optional(),
    introduce: z.array(introduceSchema).nullish().transform(value => value ?? []),
    ending: endingSchema.optional(),
    pictures: z.array(plannedPictureSchema).nullish().transform(value => value ?? []),
    /** `words`: a few words would help this learner more than a board. */
    better: z.enum(['board', 'words']).default('board'),
});

export const stepSchema = z.object({
    type: z.literal('step'),
    name: text,
    sentences: z.array(sentenceSchema),
});

export const finalSchema = z.object({
    type: z.literal('final'),
    /** The question the own-words box asks. */
    question: text,
    /** Hidden from the learner until they have answered. */
    answer: text,
    /** The place and the exact words of the lesson that make the answer true. */
    at: optionalText,
    quote: optionalText,
});

export const endSchema = z.object({ type: z.literal('end') });

export const explainItemSchema = z.discriminatedUnion('type', [planSchema, stepSchema, finalSchema, endSchema]);

export type Move = z.infer<typeof moveSchema>;
export type MoveType = Move['type'];
export type Sentence = z.infer<typeof sentenceSchema>;
export type PictureRequest = z.infer<typeof pictureRequestSchema>;
export type ExplainPlan = z.infer<typeof planSchema>;
export type PlanIntroduce = z.infer<typeof introduceSchema>;
export type ExplainStep = z.infer<typeof stepSchema>;
export type ExplainFinal = z.infer<typeof finalSchema>;
export type ExplainItem = z.infer<typeof explainItemSchema>;

/** The issues of a zod error as one line each, for the model to read. (Copied from `src/ai/structured`: it is three lines and importing it loads the AI SDK.) */
export const describeIssues = (error: z.ZodError): string[] => error.issues.map(issue => `${issue.path.join('.') || '(root)'}: ${issue.message}`);

/** The names of the steps of a plan, in order. */
export const stepNames = (plan: Pick<ExplainPlan, 'steps'>): string[] => plan.steps.map(step => step.name);

