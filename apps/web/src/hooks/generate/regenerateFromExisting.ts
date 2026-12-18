import type { GenerateStreamRequest, GenerateStreamStatus } from './generateStream';
import type { ValidateGeneratedDataResult } from './type';

export type RegenerateTarget = 'flashcard' | 'quiz';

/** The v4 request for regenerating from content the Learner already has: `content` goes as plain text. */
export const regenerateRequest = (content: string, type: RegenerateTarget): GenerateStreamRequest => ({
    content,
    type,
});

/** The reply of a flashcard or quiz generation is a list of items; anything else is not usable. */
export const validateRegeneratedItems = (data: object[]): ValidateGeneratedDataResult<object[]> =>
    Array.isArray(data) && data.length > 0
        ? { ok: true, data }
        : { ok: false, error: new Error('The reply has no items') };

/** A generation that is over, whether it completed, failed or was stopped: whoever waits for it can stop waiting. */
export const hasGenerationEnded = (status: GenerateStreamStatus): boolean =>
    status === 'completed' || status === 'error' || status === 'stopped';
