import type { BoardLanguage } from '../boardChecks';
import { checkQuestion, type ReasonCode } from './questionChecks';
import { questionItemSchema, type StepQuestion } from './questionFormat';
import { partsAtEnd, type ToldStep } from './questionParts';
import { createObjectParser } from './parser';

/**
 * The request for the questions of the steps (docs/whiteboard-step-questions.md), read as it streams: each line is checked and
 * handed over as soon as it is complete, in step order, so the first question reaches the page as early as possible.
 *
 * **Nothing here can go wrong for the explanation.** The steps are already told and accepted; this only adds a question to a
 * step that passes the checks. A provider error, an over-quota answer, nonsense, a timeout: the session just ends, and the steps
 * have no question. It never throws and never asks again. What it counts is numbers and reason codes, never lesson text.
 */

/** The text of the one request. The caller picks the provider. */
export type QuestionStreamer = (prompt: string, options: { system: string; signal: AbortSignal }) => AsyncIterable<string>;

export type QuestionEvent = { type: 'question'; index: number; question: StepQuestion };

export type LeftOutCode = ReasonCode | 'malformed' | 'unknown-step' | 'repeated-step' | 'out-of-order';

export interface QuestionSummary {
    /** The steps that were told. */
    steps: number;
    /** The lines of the reply that were objects of the format (well formed or not). */
    asked: number;
    /** The questions handed over. */
    kept: number;
    leftOut: Partial<Record<LeftOutCode, number>>;
    /** `done`: the reply was read to its end or to the last step. `error`: the provider failed. `timeout`. `aborted`: the learner left. */
    ended: 'done' | 'error' | 'timeout' | 'aborted';
}

/** A request that takes longer than this is given up, and the steps stay without a question. */
export const QUESTIONS_TIMEOUT_MS = 90_000;

export async function* runQuestionSession(input: {
    streamer: QuestionStreamer;
    prompts: { system: string; first: string };
    steps: ToldStep[];
    language: BoardLanguage;
    /** The learner left: the request to the provider is stopped and nothing more is handed over. */
    signal?: AbortSignal;
    timeoutMs?: number;
    /** Called once, when the session ends, with counts and reason codes only. */
    onSummary?: (summary: QuestionSummary) => void;
}): AsyncGenerator<QuestionEvent, void, unknown> {
    const { streamer, prompts, steps, language, signal, timeoutMs = QUESTIONS_TIMEOUT_MS, onSummary } = input;
    const summary: QuestionSummary = { steps: steps.length, asked: 0, kept: 0, leftOut: {}, ended: 'done' };
    const leave = (code: LeftOutCode) => void (summary.leftOut[code] = (summary.leftOut[code] ?? 0) + 1);
    if (signal?.aborted) return void onSummary?.({ ...summary, ended: 'aborted' });

    const parser = createObjectParser(questionItemSchema, undefined);
    const controller = new AbortController();
    const stop = () => controller.abort();
    signal?.addEventListener('abort', stop);
    let timedOut = false;
    const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
    }, timeoutMs);
    const seen = new Set<number>();
    let highest = 0;

    try {
        for await (const chunk of streamer(prompts.first, { system: prompts.system, signal: controller.signal })) {
            if (controller.signal.aborted) break;
            let last = false;
            for (const item of parser.push(chunk)) {
                summary.asked++;
                if (!item.ok) {
                    leave('malformed');
                    continue;
                }
                const { step: number, ask, answer, why, help } = item.value;
                const question: StepQuestion = { ask, answer, why, help };
                if (number < 1 || number > steps.length) leave('unknown-step');
                else if (seen.has(number)) leave('repeated-step');
                else if (number < highest) leave('out-of-order');
                else {
                    seen.add(number);
                    highest = number;
                    const reasons = checkQuestion(question, { steps: steps.slice(0, number), parts: partsAtEnd(steps, number - 1), language });
                    for (const code of new Set(reasons.map(reason => reason.code))) leave(code);
                    if (reasons.length === 0) {
                        if (signal?.aborted) break;
                        summary.kept++;
                        yield { type: 'question', index: number - 1, question };
                    }
                    // the last step has its line: the rest of the reply is not wanted
                    if (number === steps.length) last = true;
                }
                if (controller.signal.aborted) break;
            }
            if (last) break;
        }
        summary.ended = signal?.aborted ? 'aborted' : timedOut ? 'timeout' : 'done';
    } catch {
        summary.ended = signal?.aborted ? 'aborted' : timedOut ? 'timeout' : 'error';
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', stop);
        controller.abort();
        onSummary?.(summary);
    }
}
