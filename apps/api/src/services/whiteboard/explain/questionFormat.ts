import { z } from 'zod/v4';

/**
 * The reply of the request for questions (docs/whiteboard-step-questions.md, "How it works"): one JSON object for each step that
 * has a question, in step order, each on one line. A step with no fair question has no object. The objects are read as they
 * stream; what is malformed or fails a check is left out, and that never changes a step.
 */

export const stepQuestionSchema = z.object({
    /** The question: one or two short sentences, with a new case. */
    ask: z.string(),
    /** The id of the one part of the board that answers it. */
    answer: z.string(),
    /** One sentence with the reason. Said when the answer is right, and when it is shown. */
    why: z.string(),
    /** The sentence to tell again after a wrong tap: its step and its number, both from 1. */
    help: z.object({ step: z.number().int(), sentence: z.number().int() }),
});

export type StepQuestion = z.infer<typeof stepQuestionSchema>;

/** One line of the reply: the question of a step, with the number of the step (from 1). */
export const questionItemSchema = stepQuestionSchema.extend({ type: z.literal('question'), step: z.number().int() });

export type QuestionItem = z.infer<typeof questionItemSchema>;
