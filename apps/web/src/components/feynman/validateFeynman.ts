import type { ValidateGeneratedDataFn } from '@/hooks/generate/type';
import type { IFeynmanResponseQuestion, IFeynmanReviewedResponse } from './types';

/**
 * Checks of the two JSON replies of the Feynman screen. The Local Service already checks the shape against its schema;
 * these keep the screen safe from a reply that is valid JSON but empty or of another shape (a refusal, `{}`), which
 * would otherwise be stored and shown as "no question".
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const strings = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim() !== '') : [];

export const validateFeynmanQuestion: ValidateGeneratedDataFn<IFeynmanResponseQuestion> = (data) => {
    if (!isRecord(data) || !Array.isArray(data.questions)) {
        return { ok: false, error: new Error('The reply has no questions') };
    }

    const questions = data.questions
        .map((question) => (typeof question === 'string' ? { content: question } : question))
        .filter((question): question is { content: string } => isRecord(question) && typeof question.content === 'string')
        .filter((question) => question.content.trim() !== '');
    if (questions.length === 0) return { ok: false, error: new Error('The reply has no questions') };

    const detectedGaps = Array.isArray(data.detectedGaps)
        ? data.detectedGaps.filter(
              (gap): gap is { word: string; suggestion: string } =>
                  isRecord(gap) && typeof gap.word === 'string' && typeof gap.suggestion === 'string',
          )
        : [];

    return { ok: true, data: { questions, hints: strings(data.hints), detectedGaps } };
};

export const validateFeynmanReview: ValidateGeneratedDataFn<IFeynmanReviewedResponse> = (data) => {
    if (!isRecord(data) || !isRecord(data.scores) || !isRecord(data.feedback)) {
        return { ok: false, error: new Error('The reply is not a review') };
    }
    return { ok: true, data };
};
