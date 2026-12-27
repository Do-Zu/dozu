import { z } from 'zod/v4';

/**
 * The three formats of the whiteboard (docs/lesson-whiteboard.md: "Board format" and "Explanation check"). Like the
 * other formats they keep unknown keys, and a field a weaker model may leave out has an empty default, so the app
 * reads one shape. An empty `at` or `quote` means "none".
 */

const text = z.string();
const optionalText = z.string().default('');

const part = z.looseObject({
    id: text,
    title: text,
    /** A few words under the title. */
    note: optionalText,
    /** `lesson`: the lesson says it, and `at` and `quote` show where. `added`: the AI adds it. */
    source: z.enum(['lesson', 'added']),
    /** A video time such as `12:24`, or a PDF page such as `p. 4`. */
    at: optionalText,
    /** The exact words of the lesson at `at`. */
    quote: optionalText,
});

const choice = z.looseObject({
    text,
    correct: z.boolean(),
    /** Shown at once when the learner picks it. For a wrong choice: why it does not fit, without the answer. */
    feedback: text,
});

export const boardSchema = z.looseObject({
    shape: z.enum(['map', 'steps']),
    question: text,
    parts: z.array(part),
    links: z.array(z.looseObject({ from: text, to: text, label: optionalText })),
    /** The empty box. Its `at` and `quote` are the evidence for the answer. */
    slotPartId: text,
    choices: z.array(choice),
    /** The title the empty box gets once it is filled. */
    answerTitle: text,
    explain: z.looseObject({ question: text, keyPoints: z.array(text), modelAnswer: text }),
    /** The one review card, offered after the explanation. */
    card: z.looseObject({ front: text, back: text }),
    /** `chat` when words would help more than a board. */
    better: z.enum(['board', 'chat']),
    /** The passage depends on something shown on screen. */
    needsScreen: z.boolean(),
});

export const objectionSchema = z.looseObject({
    verdict: z.enum(['supported', 'too_simple', 'wrong']),
    reply: text,
    /** For `supported`: the words of the lesson that back the board, found at `at`. */
    quote: optionalText,
    at: optionalText,
    /** For `too_simple` and `wrong`: what the board should say instead. Kept with the board. */
    correction: optionalText,
});

export const POINT_STATUSES = ['present', 'missing', 'wrong', 'unsure'] as const;
export const EXPLANATION_OUTCOMES = ['complete', 'one_gap', 'wrong', 'too_vague', 'shown'] as const;

export const explanationSchema = z.looseObject({
    points: z.array(z.looseObject({ point: z.number().int(), status: z.enum(POINT_STATUSES) })),
    outcome: z.enum(EXPLANATION_OUTCOMES),
    reply: text,
});

export type WhiteboardBoard = z.infer<typeof boardSchema>;
export type WhiteboardPart = WhiteboardBoard['parts'][number];
export type WhiteboardObjection = z.infer<typeof objectionSchema>;
export type WhiteboardExplanation = z.infer<typeof explanationSchema>;
