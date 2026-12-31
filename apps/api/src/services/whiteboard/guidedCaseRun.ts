import type { BoardLanguage } from './boardChecks';
import type { GuidedFinal, GuidedStep } from './guidedFormat';
import { unitsFromExcerpts } from './guidedPassage';
import { guidedPrompts } from './guided.prompt';
import { runGuidedSession, type GuidedEvent, type GuidedStreamer } from './guidedSession';
import type { RequestBudget } from './requestBudget';

/**
 * Runs one guided session on a made-up passage and records everything the quality test needs: what each request sent
 * and got back, when each step passed its checks (from the start of the session), and the numbers per session. For the
 * tests of the tutor; nothing in the app calls it.
 */

export interface GuidedCase {
    id: string;
    subject?: string;
    lang: BoardLanguage;
    format: 'video' | 'pdf';
    kind: string;
    lesson: string;
    /** One `[label] text` line each. */
    passage: string;
    confusion?: string;
}

export interface GuidedRequestRecord {
    note: 'first' | 'redo';
    prompt: string;
    text: string;
    firstChunkMs?: number;
    totalMs: number;
    error?: string;
}

export interface GuidedStats {
    steps: number;
    requests: number;
    redo: boolean;
    stopped?: string;
    /** Time from the start of the session to the first step, checked. */
    firstStepMs?: number;
    stepMs: number[];
    /** Words of each explanation, and of what is read aloud in all: the explanations and the quiz questions. */
    explanationWords: number[];
    spokenWords: number;
}

export interface GuidedRunRecord {
    id: string;
    lang: BoardLanguage;
    format: 'video' | 'pdf';
    final?: GuidedFinal;
    steps: Array<{ step: GuidedStep; elapsedMs: number; redo: boolean }>;
    requests: GuidedRequestRecord[];
    done: Extract<GuidedEvent, { type: 'done' }>;
    stats: GuidedStats;
}

const words = (text: string) => (text.match(/[\p{L}\p{N}]+/gu) ?? []).length;

export async function recordGuidedCase(input: {
    case: GuidedCase;
    streamer: GuidedStreamer;
    budget: RequestBudget;
    now?: () => number;
}): Promise<GuidedRunRecord> {
    const { case: lesson, budget } = input;
    const now = input.now ?? Date.now;
    const requests: GuidedRequestRecord[] = [];

    const streamer: GuidedStreamer = (prompt, options) =>
        (async function* () {
            const record: GuidedRequestRecord = { note: requests.length === 0 ? 'first' : 'redo', prompt, text: '', totalMs: 0 };
            requests.push(record);
            const began = now();
            try {
                for await (const chunk of input.streamer(prompt, options)) {
                    record.firstChunkMs ??= now() - began;
                    record.text += chunk;
                    yield chunk;
                }
            } catch (error) {
                record.error = error instanceof Error ? error.message : String(error);
                throw error;
            } finally {
                record.totalMs = now() - began;
            }
        })();

    const prompts = guidedPrompts({ title: lesson.lesson, kind: lesson.kind, language: lesson.lang, sourceKind: lesson.format, excerpts: lesson.passage, confusion: lesson.confusion });
    const events: GuidedEvent[] = [];
    for await (const event of runGuidedSession({ streamer, prompts, context: { units: unitsFromExcerpts(lesson.passage), language: lesson.lang }, budget, now })) events.push(event);

    const done = events.find((event): event is Extract<GuidedEvent, { type: 'done' }> => event.type === 'done')!;
    const final = events.find((event): event is Extract<GuidedEvent, { type: 'final' }> => event.type === 'final')?.final;
    const steps = events.flatMap(event => (event.type === 'step' ? [{ step: event.step, elapsedMs: event.elapsedMs, redo: event.redo }] : []));
    const explanationWords = steps.map(({ step }) => words(step.explanation));

    return {
        id: lesson.id,
        lang: lesson.lang,
        format: lesson.format,
        final,
        steps,
        requests,
        done,
        stats: {
            steps: steps.length,
            requests: done.requests,
            redo: done.redo,
            stopped: done.stopped,
            firstStepMs: steps[0]?.elapsedMs,
            stepMs: steps.map(entry => entry.elapsedMs),
            explanationWords,
            spokenWords: explanationWords.reduce((sum, count) => sum + count, 0) + steps.reduce((sum, { step }) => sum + words(step.quiz.question), 0),
        },
    };
}
