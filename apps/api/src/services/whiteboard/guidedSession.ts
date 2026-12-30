import type { GuidedFinal, GuidedStep } from './guidedFormat';
import { checkFinal, checkStep, type GuidedCheckContext } from './guidedChecks';
import { createGuidedParser } from './guidedParser';
import { RequestBudgetError, type RequestBudget } from './requestBudget';

/**
 * One guided session (docs/whiteboard-guided-session.md): one streamed request, whose steps are read, checked and
 * handed over one by one as soon as each is complete. When something fails its checks, one more request redoes the
 * rest, given the steps that were good and the problems. If that fails too, the session stops and keeps the steps it
 * has. A request to the provider is counted in the budget before it is sent, and refused when none is left.
 */

/** The text of one request, as it is written. The caller picks the provider; this module knows only the text. */
export type GuidedStreamer = (prompt: string, options: { system: string; signal: AbortSignal }) => AsyncIterable<string>;

export interface GuidedPrompts {
    system: string;
    /** The first request. */
    first: string;
    /** The redo: the final object when it was good (so it is not written again), the finished steps and what went wrong. */
    redo: (kept: { final?: GuidedFinal; steps: GuidedStep[]; problems: string[] }) => string;
}

export type GuidedStop = 'redo-failed' | 'provider' | 'budget';

export type GuidedEvent =
    | { type: 'final'; final: GuidedFinal; elapsedMs: number }
    | { type: 'step'; step: GuidedStep; index: number; elapsedMs: number; redo: boolean }
    | {
          type: 'done';
          steps: number;
          requests: number;
          redo: boolean;
          /** Why the session ended before the model said it was finished. */
          stopped?: GuidedStop;
          /** The problems of the last failure, or the provider's message. */
          problems: string[];
          /** `chat`: the model judged that words would help more than a board. */
          better?: 'board' | 'chat';
          elapsedMs: number;
      };

type Outcome = { ok: true } | { ok: false; problems: string[] };

export function runGuidedSession(input: {
    streamer: GuidedStreamer;
    prompts: GuidedPrompts;
    context: GuidedCheckContext;
    budget: RequestBudget;
    now?: () => number;
}): AsyncGenerator<GuidedEvent, void, unknown> {
    const { streamer, prompts, context, budget } = input;
    const now = input.now ?? Date.now;
    const began = now();
    const elapsed = () => now() - began;

    let final: GuidedFinal | undefined;
    const steps: GuidedStep[] = [];
    let requests = 0;
    let redo = false;

    /** Reads one request's text. Gives events as steps pass their checks; returns how it ended. */
    async function* consume(prompt: string, isRedo: boolean): AsyncGenerator<GuidedEvent, Outcome, unknown> {
        const parser = createGuidedParser();
        const controller = new AbortController();
        let finished = false;
        let problems: string[] | undefined;

        try {
            for await (const chunk of streamer(prompt, { system: prompts.system, signal: controller.signal })) {
                for (const item of parser.push(chunk)) {
                    if (!item.ok) {
                        problems = item.problems;
                        break;
                    }
                    const value = item.value;
                    if (value.type === 'end') {
                        finished = true;
                    } else if (value.type === 'final') {
                        if (final) continue;
                        const found = checkFinal(value, context);
                        if (found.length > 0) {
                            problems = found;
                            break;
                        }
                        final = value;
                        yield { type: 'final', final, elapsedMs: elapsed() };
                        if (final.better === 'chat') finished = true;
                    } else if (!final) {
                        problems = ['The reply must begin with the final object, before any step.'];
                        break;
                    } else {
                        const checked = checkStep(value, { final, earlier: steps }, context);
                        if (checked.problems.length > 0) {
                            problems = checked.problems;
                            break;
                        }
                        steps.push(checked.step);
                        yield { type: 'step', step: checked.step, index: steps.length - 1, elapsedMs: elapsed(), redo: isRedo };
                    }
                }
                if (problems || finished) break;
            }
        } finally {
            controller.abort();
        }

        if (problems) return { ok: false, problems };
        if (!finished) {
            const { cutOff } = parser.end();
            return { ok: false, problems: [cutOff ? 'The reply stopped in the middle of a step.' : 'The reply stopped before the end object.'] };
        }
        if (steps.length === 0 && final?.better !== 'chat') return { ok: false, problems: ['The session has no steps. Write the steps, one after the other, then the end object.'] };
        return { ok: true };
    }

    async function* run(): AsyncGenerator<GuidedEvent, void, unknown> {
        const done = (stopped: GuidedStop | undefined, problems: string[]): GuidedEvent => ({
            type: 'done',
            steps: steps.length,
            requests,
            redo,
            stopped,
            problems,
            better: final?.better,
            elapsedMs: elapsed(),
        });

        let problems: string[] = [];
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                budget.take(attempt === 0 ? 'guided session' : 'guided redo');
            } catch (error) {
                if (!(error instanceof RequestBudgetError)) throw error;
                yield done('budget', [error.message]);
                return;
            }
            requests++;
            redo = attempt === 1;

            let outcome: Outcome;
            try {
                outcome = yield* consume(attempt === 0 ? prompts.first : prompts.redo({ final, steps: [...steps], problems }), attempt === 1);
            } catch (error) {
                yield done('provider', [error instanceof Error ? error.message : String(error)]);
                return;
            }
            if (outcome.ok) {
                yield done(undefined, []);
                return;
            }
            problems = outcome.problems;
        }
        yield done('redo-failed', problems);
    }

    return run();
}
