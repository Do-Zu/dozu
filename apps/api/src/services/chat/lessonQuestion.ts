import { z } from 'zod/v4';
import { streamErrorCodeOf } from '@/ai/errors';
import type { LlmClient } from '@/ai/llmClient';
import { extractJson } from '@/ai/structured';
import type { ModelSelection } from '@/ai/types';
import logger from '@/utils/logger';
import { ChatTurn, understandPrompt, UNDERSTAND_SYSTEM_PROMPT } from './lessonChat.prompt';
import type { QuestionScope } from './lessonRetrieval';

export interface UnderstoodQuestion {
    scope: QuestionScope;
    queries: string[];
}

const reply = z.object({
    scope: z.enum(['part', 'whole']),
    queries: z.array(z.string()).default([]),
});

/** Failures that the answer itself would hit too: better told once than paid for twice. */
const FINAL_CODES = new Set(['no_provider', 'signin_required', 'usage_limit']);

const WHOLE_LESSON = /summar|overview|main points|test me|quiz me|tóm tắt|tổng quan|ý chính|kiểm tra/iu;

/** Without a usable reply: search for the question itself, and what the Learner asked before it. */
function fallback(question: string, history: ChatTurn[]): UnderstoodQuestion {
    const previous = [...history].reverse().find(turn => turn.role === 'user')?.content;
    return {
        scope: WHOLE_LESSON.test(question) ? 'whole' : 'part',
        queries: previous ? [question, previous] : [question],
    };
}

/** Turns a question of the conversation into standalone search queries, with one call to the Learner's Provider. */
export async function understandQuestion(input: {
    llm: Pick<LlmClient, 'generate'>;
    title: string;
    sample: string;
    history: ChatTurn[];
    question: string;
    selection?: ModelSelection;
    abortSignal?: AbortSignal;
}): Promise<UnderstoodQuestion> {
    const { llm, question, history, selection, abortSignal } = input;

    try {
        const { rawText } = await llm.generate('LESSON_CHAT', understandPrompt(input), {
            system: UNDERSTAND_SYSTEM_PROMPT,
            temperature: 0,
            selection,
            abortSignal,
            maxRetries: 0,
        });
        const json = extractJson(rawText);
        const parsed = json.ok ? reply.safeParse(json.value) : undefined;
        if (!parsed?.success) return fallback(question, history);

        const rewritten = parsed.data.queries.map(q => q.trim()).filter(Boolean);
        // the question as typed stays one of the queries, in case the rewrite lost what it asks
        return { scope: parsed.data.scope, queries: [...new Set([...rewritten.slice(0, 3), question])] };
    } catch (error) {
        if (abortSignal?.aborted || FINAL_CODES.has(streamErrorCodeOf(error))) throw error;
        logger.warn(`Lesson chat: the question could not be rewritten: ${(error as Error).message}`);
        return fallback(question, history);
    }
}
