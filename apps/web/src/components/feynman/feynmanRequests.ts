import type { GenerateStreamRequest } from '@/hooks/generate/generateStream';
import { TYPE_GENERATE } from './config';
import type { IFeynmanResponseQuestion } from './types';

/** The v4 stream request that asks for the questions, hints and gaps of the origin content. */
export const buildQuestionRequest = (originContent: string): GenerateStreamRequest => ({
    content: originContent,
    type: TYPE_GENERATE.QUESTION,
});

/** The text a review is written from: what the Learner was asked and hinted, and their own explanation. */
export const buildReviewContent = (questions: IFeynmanResponseQuestion | null | undefined, explanation: string) =>
    [
        'Questions',
        questions?.questions.map((q) => q.content.trim()).join('\n'),
        '',
        'Hints',
        questions?.hints?.join('\n'),
        '',
        'Detected Gaps',
        questions?.detectedGaps?.map((gap) => `${gap.word}: ${gap.suggestion}`).join('\n'),
        '',
        'User Explanation',
        explanation,
    ].join('\n');

export const buildReviewRequest = (
    questions: IFeynmanResponseQuestion | null | undefined,
    explanation: string,
): GenerateStreamRequest => ({
    content: buildReviewContent(questions, explanation),
    type: TYPE_GENERATE.REVIEW,
});
