import type { GenerateStreamRequest } from '@/hooks/generate/generateStream';
import { TYPE_GENERATE } from './config';
import type { IFeynmanResponseQuestion } from './types';

/** The v4 stream request that asks for the questions, hints and gaps of the origin content. */
export const buildQuestionRequest = (originContent: string): GenerateStreamRequest => ({
    content: originContent,
    type: TYPE_GENERATE.QUESTION,
});

/**
 * The review request. `content` is the Learner's own explanation and nothing else; the questions they were asked and
 * the lesson to check them against are their own fields. Hints and gaps were written by the AI and are left out.
 */
export const buildReviewRequest = (
    explanation: string,
    questions: IFeynmanResponseQuestion | null | undefined,
    lessonText: string,
): GenerateStreamRequest => ({
    content: explanation,
    type: TYPE_GENERATE.REVIEW,
    options: {
        feynmanReviewOptions: { questions: questions?.questions.map((q) => q.content.trim()) ?? [], lessonText },
    },
});
