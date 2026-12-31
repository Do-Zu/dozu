import { llmClient, parseModelSelection, StructuredOutputError, type LlmClient } from '@/ai';
import { BadRequest } from '@/core/error';
import { loadLessonSource, type LessonSource } from '@/services/chat/lessonSource';
import type { BoardLanguage } from './boardChecks';
import { kindPromptOf, parseBoardKind, parsePassage, readPassage } from './boardPassage';
import type { Move } from './explain/format';
import { explainPrompts } from './explain/prompts';
import { runExplainSession, type ExplainStreamer } from './explain/session';
import { isLanguage, MAX_CONFUSION_LENGTH, optionalText } from './lessonBoard.service';

/**
 * A passage explained step by step (docs/whiteboard-guided-session.md), as a trial that learners do not see. The explanation
 * is written by the learner's own Provider with the prompts and checks of the AI test (`./explain`), and streamed: the plan,
 * then each step once it has passed its checks. Unchecked text is never handed over. **Nothing is stored**: there is no
 * repository here, and the learner's saved board is never read, replaced or deleted. The trial has no final question, so
 * the request to the Provider stops when every step of the plan is told.
 */

/** A sentence as the player reads it: its words, where they come from, and what happens on the board while they are told. */
export interface ExplainedSentence {
    say: string;
    source: 'lesson' | 'added';
    at: string;
    moves: Move[];
}

export interface ExplainedStep {
    name: string;
    sentences: ExplainedSentence[];
}

export type ExplainStreamEvent =
    | { type: 'plan'; title: string; steps: string[] }
    | { type: 'step'; index: number; step: ExplainedStep }
    /** `words`: a few plain words would help the learner more than a board, so the page offers the lesson chat. */
    | { type: 'completed'; outcome: 'complete' | 'words'; steps: number };

export interface ExplainDeps {
    llm: Pick<LlmClient, 'stream'>;
    loadSource: (topicId: number) => Promise<LessonSource | null>;
}

const defaultDeps: ExplainDeps = { llm: llmClient, loadSource: loadLessonSource };

export interface ExplainRequest {
    userId: number;
    topicId: number;
    title: string;
    passage: unknown;
    kind: unknown;
    confusion?: unknown;
    language?: unknown;
    model?: unknown;
}

export function createExplainService(deps: ExplainDeps = defaultDeps) {
    return {
        /**
         * Checks the request now, so a bad one fails before any request to the Provider, then returns the events. Closing the
         * connection (`abortSignal`) stops the Provider and ends the events. A failure after some steps is thrown after them,
         * with the code of the Provider's own error or `invalid_output`.
         */
        async explain(request: ExplainRequest, abortSignal?: AbortSignal): Promise<AsyncGenerator<ExplainStreamEvent, void, unknown>> {
            const { topicId, title } = request;
            const source = await deps.loadSource(topicId);
            if (!source) throw new BadRequest('Boards are not available for this lesson');

            const kind = parseBoardKind(request.kind);
            // a term is answered in the lesson chat, and never with a board or an explanation
            if (kind === 'term') throw new BadRequest('A term is answered in the lesson chat');
            const text = readPassage(source, parsePassage(request.passage, source));
            const language: BoardLanguage = request.language === undefined ? 'en' : (request.language as BoardLanguage);
            if (!isLanguage(language)) throw new BadRequest('language must be "en" or "vi"');
            const confusion = optionalText(request.confusion, 'confusion', MAX_CONFUSION_LENGTH);
            const selection = parseModelSelection(request.model);

            const prompts = explainPrompts({ title, kind: kindPromptOf(kind), language, sourceKind: source.kind, excerpts: text.excerpts, confusion: confusion || undefined });
            const streamer: ExplainStreamer = (prompt, options) =>
                deps.llm.stream('WHITEBOARD_EXPLAIN', prompt, {
                    system: options.system,
                    selection,
                    abortSignal: options.signal,
                    // the Provider may bill every request: the one redo of the session is the only repeat
                    maxRetries: 0,
                    reasoningEffort: 'low',
                });

            return events({ streamer, prompts, context: { units: text.units, language }, signal: abortSignal });
        },
    };
}

async function* events(input: Parameters<typeof runExplainSession>[0]): AsyncGenerator<ExplainStreamEvent, void, unknown> {
    // what each id on the board stands for: the player shows the two sides of a comparison by the words it is given, not by ids
    const labels = new Map<string, string>();
    const named = (id: string) => labels.get(id) ?? id;
    for await (const event of runExplainSession(input)) {
        if (event.type === 'plan') {
            yield { type: 'plan', title: event.plan.title, steps: event.plan.steps.map(step => step.name) };
        } else if (event.type === 'step') {
            const sentences = event.step.sentences.map(({ say, source, at, move }): ExplainedSentence => {
                if (move.type === 'place') labels.set(move.id, move.name);
                else if (move.type === 'write') labels.set(move.id, move.text);
                // the trial looks up no pictures: a picture move would draw an empty frame, so the words are told with no move. The thing it
                // belongs to was placed by an earlier sentence, and later moves still name it by its id
                if (move.type === 'picture') return { say, source, at, moves: [] };
                return { say, source, at, moves: [move.type === 'compare' ? { ...move, a: named(move.a), b: named(move.b) } : move] };
            });
            yield { type: 'step', index: event.index, step: { name: event.step.name, sentences } };
        } else if (event.stopped === 'provider') {
            // the Provider's own error, so its code (no provider, over quota, signed out...) is the one `make` gives
            throw event.error;
        } else if (event.stopped === 'redo-failed') {
            throw new StructuredOutputError('The explanation could not be finished: it did not pass the checks of the app.', '', event.problems);
        } else {
            yield { type: 'completed', outcome: event.better === 'words' ? 'words' : 'complete', steps: event.steps };
        }
    }
}

export const explainService = createExplainService();
