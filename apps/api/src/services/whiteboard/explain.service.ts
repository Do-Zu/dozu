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

/** What the player reads from a name: the same name in another case or with other spaces is the same name. */
const sameName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * The player draws and reads the things a move names as the words it is given, so a move that says "a2" would show "a2". This gives
 * each id on the board a label that stays apart from the others ("blood" and "blood (2)"), and puts the label in the place of the
 * id where the player shows it: the two sides of a comparison, and the things a search looks through and the one it found. Everything
 * else still names things by id, which the player resolves to the thing placed (and never to a chip or a side, whose labels it keeps
 * apart from the things' own names).
 */
function createLabels() {
    const labels = new Map<string, string>();
    const taken = new Set<string>();
    const distinct = (name: string, used: Set<string>) => {
        let label = name;
        for (let n = 2; used.has(sameName(label)); n++) label = `${name} (${n})`;
        return label;
    };
    return {
        /** A thing placed: its label, which is its name, or its name with a number when an earlier thing has it. */
        place(id: string, name: string) {
            const label = distinct(name, taken);
            taken.add(sameName(label));
            labels.set(id, label);
            return label;
        },
        /** Written text is its own label; text written twice keeps one label, and the player points both at the first. */
        write(id: string, text: string) {
            taken.add(sameName(text));
            labels.set(id, text);
        },
        named: (id: string) => labels.get(id) ?? id,
        /** The things looked through, each with a label of its own in the list, and the label of the one that was found. */
        through(ids: string[], found: string) {
            const used = new Set<string>();
            const through = ids.map(id => {
                const label = distinct(labels.get(id) ?? id, used);
                used.add(sameName(label));
                return label;
            });
            const at = ids.indexOf(found);
            return { through, found: at >= 0 ? through[at] : labels.get(found) ?? found };
        },
    };
}

async function* events(input: Parameters<typeof runExplainSession>[0]): AsyncGenerator<ExplainStreamEvent, void, unknown> {
    const board = createLabels();
    for await (const event of runExplainSession(input)) {
        if (event.type === 'plan') {
            yield { type: 'plan', title: event.plan.title, steps: event.plan.steps.map(step => step.name) };
        } else if (event.type === 'step') {
            const sentences = event.step.sentences.map(({ say, source, at, move }): ExplainedSentence => {
                // the trial looks up no pictures: a picture move would draw an empty frame, so the words are told with no move. The thing it
                // belongs to was placed by an earlier sentence, and later moves still name it by its id
                if (move.type === 'picture') return { say, source, at, moves: [] };
                if (move.type === 'place') return { say, source, at, moves: [{ ...move, name: board.place(move.id, move.name) }] };
                if (move.type === 'write') board.write(move.id, move.text);
                if (move.type === 'compare') return { say, source, at, moves: [{ ...move, a: board.named(move.a), b: board.named(move.b) }] };
                if (move.type === 'search') return { say, source, at, moves: [{ ...move, ...board.through(move.through, move.found) }] };
                return { say, source, at, moves: [move] };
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
