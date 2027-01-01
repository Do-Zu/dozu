import { checkComplete, checkPlan, checkStep, emptyBoard, type BoardState, type ExplainCheckContext } from './checks';
import type { ExplainFinal, ExplainPlan, ExplainStep } from './format';
import { createExplainParser } from './parser';

/**
 * One explaining session on one passage (docs/whiteboard-explain-test.md): one streamed request, whose objects are read,
 * checked and handed over one by one as soon as each is complete. When something fails its checks, one more request
 * redoes the rest, given the plan and the steps that were good and the problems. If that fails too, the session stops and
 * keeps the steps it has.
 *
 * What differs from the session of the test: there is no final question (the trial of the app has none), so the session is
 * complete when every step of the plan has passed its checks, and the request to the provider is stopped there, not
 * read to the end object. Nothing is counted in a budget or stamped with a time: the learner's own provider answers.
 */

/** The text of one request, as it is written. The caller picks the provider; this module knows only the text. */
export type ExplainStreamer = (prompt: string, options: { system: string; signal: AbortSignal; note: string }) => AsyncIterable<string>;

export interface ExplainPrompts {
    system: string;
    /** The first request. */
    first: string;
    /** The redo: the plan and steps that were good, and what went wrong. */
    redo: (kept: { plan?: ExplainPlan; steps: ExplainStep[]; final?: ExplainFinal; problems: string[] }) => string;
}

export type ExplainStop = 'redo-failed' | 'provider';

export type ExplainEvent =
    | { type: 'plan'; plan: ExplainPlan }
    | { type: 'step'; step: ExplainStep; index: number }
    | {
          type: 'done';
          /** The steps that passed their checks and were handed over. */
          steps: number;
          redo: boolean;
          /** Why the session ended before every step of the plan was told. */
          stopped?: ExplainStop;
          /** The problems of the last failure, or the provider's message. */
          problems: string[];
          /** `words`: the model judged that words alone would help more than a board. */
          better: 'board' | 'words';
          /** With `stopped: 'provider'`: what the provider's request threw, as it was thrown, so that its code is not lost. */
          error?: unknown;
      };

type Outcome = { ok: true } | { ok: false; problems: string[] };

export function runExplainSession(input: {
    streamer: ExplainStreamer;
    prompts: ExplainPrompts;
    context: ExplainCheckContext;
    /** The learner left: the request to the provider is stopped and nothing more is handed over, not even `done`. */
    signal?: AbortSignal;
}): AsyncGenerator<ExplainEvent, void, unknown> {
    const { streamer, prompts, context, signal } = input;

    let plan: ExplainPlan | undefined;
    const steps: ExplainStep[] = [];
    let board: BoardState = emptyBoard();
    let redo = false;

    /** Reads one request's text. Gives events as objects pass their checks; returns how it ended. */
    async function* consume(prompt: string, note: string): AsyncGenerator<ExplainEvent, Outcome, unknown> {
        const parser = createExplainParser();
        const controller = new AbortController();
        const leave = () => controller.abort();
        signal?.addEventListener('abort', leave);
        let finished = false;
        let problems: string[] | undefined;
        /** A failure always has a reason: an empty list is not a failure (it is what a passed check gives), so it is never kept as one. */
        const fail = (found: string[]) => {
            problems = found.length > 0 ? found : ['The reply did not pass the checks.'];
        };

        try {
            for await (const chunk of streamer(prompt, { system: prompts.system, signal: controller.signal, note })) {
                if (signal?.aborted) break;
                for (const item of parser.push(chunk)) {
                    // everything the reply says after the last step (the final object, the end, an extra step) is not read, whatever came in the same chunk
                    if (finished) break;
                    if (!item.ok) {
                        fail(item.problems);
                        break;
                    }
                    const value = item.value;
                    if (value.type === 'plan') {
                        if (plan) continue;
                        const found = checkPlan(value, context);
                        if (found.length > 0) {
                            fail(found);
                            break;
                        }
                        plan = value;
                        yield { type: 'plan', plan };
                        if (plan.better === 'words') finished = true;
                    } else if (!plan) {
                        fail(['The reply must begin with the plan object, before any step.']);
                        break;
                    } else if (value.type === 'step') {
                        const checked = checkStep(value, { plan, index: steps.length, board, earlier: steps.flatMap(done => done.sentences.map(sentence => sentence.say)) }, context);
                        if (checked.problems.length > 0) {
                            fail(checked.problems);
                            break;
                        }
                        steps.push(checked.step);
                        board = checked.board;
                        yield { type: 'step', step: checked.step, index: steps.length - 1 };
                        // every step of the plan is told: the final question is not part of this trial, so the request stops here
                        if (steps.length === plan.steps.length) finished = true;
                    } else if (value.type === 'final') {
                        // a final object before the last step is a reply that left steps out
                        const missing = checkComplete(plan, steps.length);
                        if (missing.length === 0) finished = true;
                        else fail(missing);
                        break;
                    } else {
                        fail(['The end object came before the final object. Write every step of the plan first.']);
                        break;
                    }
                }
                if (problems || finished) break;
            }
        } finally {
            signal?.removeEventListener('abort', leave);
            controller.abort();
        }

        if (signal?.aborted) return { ok: true };
        if (problems) return { ok: false, problems };
        if (!finished) {
            const { cutOff } = parser.end();
            return { ok: false, problems: [cutOff ? 'The reply stopped in the middle of an object.' : 'The reply stopped before every step of the plan was written.'] };
        }
        if (plan?.better === 'board' && steps.length === 0) return { ok: false, problems: ['The session has no steps. Write the steps of the plan.'] };
        return { ok: true };
    }

    async function* run(): AsyncGenerator<ExplainEvent, void, unknown> {
        const done = (stopped: ExplainStop | undefined, problems: string[], error?: unknown): ExplainEvent => ({ type: 'done', steps: steps.length, redo, stopped, problems, better: plan?.better ?? 'board', ...(error === undefined ? {} : { error }) });

        let problems: string[] = [];
        for (let attempt = 0; attempt < 2; attempt++) {
            if (signal?.aborted) return;
            redo = attempt === 1;
            let outcome: Outcome;
            try {
                outcome = yield* consume(attempt === 0 ? prompts.first : prompts.redo({ plan, steps: [...steps], problems }), attempt === 0 ? 'steps' : 'redo');
            } catch (error) {
                if (signal?.aborted) return;
                yield done('provider', [error instanceof Error ? error.message : String(error)], error);
                return;
            }
            if (signal?.aborted) return;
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
