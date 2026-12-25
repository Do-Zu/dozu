import { z } from 'zod';

export const quizTypes = ['initial', 'new', 'learning', 'review', 'wrong', 'weak', 'due'] as const;

const confidenceSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);

const initialQuizConfigSchema = z.object({
    limit: z.coerce.number().min(1).optional(),
    shuffle: z.coerce.boolean().optional().default(true),
});

export const quizGenerateSchema = z.object({
    topicId: z.coerce.number(),
    type: z.enum(quizTypes),

    // Only used when type === 'initial'
    initialConfig: initialQuizConfigSchema.optional(),
});

export const quizSubmitSchema = z.object({
    quizId: z.number(),
    results: z.array(
        z.object({
            questionId: z.number(),
            correct: z.boolean(),
            userAnswerIndex: z.number().nullable(),
            confidence: confidenceSchema.optional(), 
        })
    ),
});

export const quizCreateSchema = z.object({
    topicId: z.number(),
    name: z.string().min(1),
    description: z.string().optional(),
});

export const quizRecommendSchema = z.object({
    topicId: z.coerce.number(),
});

export type QuizGenerateDto = z.infer<typeof quizGenerateSchema>;
export type QuizSubmitDto = z.infer<typeof quizSubmitSchema>;
export type QuizCreateDto = z.infer<typeof quizCreateSchema>;
export type QuizRecommendDto = z.infer<typeof quizRecommendSchema>;

/** The quiz types of the lesson quiz. `initial` above is the old name of `all`. */
export const lessonQuizTypes = ['smart', 'all', 'new', 'learning', 'review', 'weak', 'wrong', 'due'] as const;

export const quizNextSchema = z.object({
    topicId: z.coerce.number().int(),
    type: z.enum(lessonQuizTypes),
    length: z.union([z.literal('all'), z.coerce.number().int().min(1)]).default(10),
});

export const quizCountsSchema = z.object({
    topicId: z.coerce.number().int(),
});

const quizAnswerItemSchema = z
    .object({
        questionId: z.number().int(),
        correct: z.boolean(),
        userAnswerIndex: z.number().int().nullable(),
        userAnswerText: z.string().nullish(),
        confidence: confidenceSchema.optional(),
    })
    // SM-2 reads a missing confidence as "easy".
    .refine(answer => !answer.correct || answer.confidence !== undefined, {
        message: 'required for a right answer',
        path: ['confidence'],
    });

export const quizAnswerSchema = z.object({
    quizKey: z.string().min(1).max(100),
    topicId: z.number().int(),
    type: z.enum(lessonQuizTypes),
    questionsCount: z.number().int().min(1),
    answer: quizAnswerItemSchema,
});

export type QuizAnswerDto = z.infer<typeof quizAnswerSchema>;
export type LessonQuizType = (typeof lessonQuizTypes)[number];
export type QuizNextDto = z.infer<typeof quizNextSchema>;
export type QuizCountsDto = z.infer<typeof quizCountsSchema>;
