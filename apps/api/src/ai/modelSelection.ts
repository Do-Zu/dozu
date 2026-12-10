import { z } from 'zod/v4';
import { BadRequest } from '@/core/error';
import type { ModelSelection } from './types';

const selectionSchema = z.object({ connectionId: z.string().min(1), modelId: z.string().min(1) });

/**
 * The model a request asks for, checked. `undefined` and `null` mean "no choice": the Learner's default applies.
 * Anything else the caller sent along (a key, say) is dropped.
 */
export function parseModelSelection(input: unknown): ModelSelection | undefined {
    if (input === undefined || input === null) return undefined;
    const parsed = selectionSchema.safeParse(input);
    if (!parsed.success) throw new BadRequest('model must be { connectionId, modelId }');
    return parsed.data;
}
