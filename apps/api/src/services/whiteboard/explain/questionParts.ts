import { normalizeWords } from '../boardChecks';
import type { Move } from './format';

/**
 * The parts of the board that can be tapped when a step ends (docs/whiteboard-step-questions.md): every thing placed and every
 * text written so far, minus anything a `keep` move sent away. Two parts with the same name are told apart, so that a part is
 * never only "the box". Pure: the same steps always give the same parts, in the order they were made.
 *
 * The steps are the ones the player reads, with their things already named by the labels it shows (`createLabels` in
 * `explain.service.ts`), so the name of a part here is the name on the board.
 */

/** A step as it was told: its sentences, each with the moves that happened while it was said. */
export interface ToldStep {
    name: string;
    sentences: Array<{ say: string; moves: Move[] }>;
}

export interface Part {
    id: string;
    kind: 'thing' | 'text';
    /** The name as the board shows it: a thing's label, or the written words (shortened when long). */
    name: string;
    /** The name the AI is given: the name, with "(1 of 2)" when another part has the same name. */
    display: string;
    /** The step (from 1) whose sentence made it. */
    step: number;
}

/** At least this many parts must stand on the board, or there is no fair question. */
export const MIN_PARTS = 3;

const MAX_NAME = 90;
const short = (text: string) => {
    const one = text.replace(/\s+/g, ' ').trim();
    return one.length > MAX_NAME ? `${one.slice(0, MAX_NAME - 1)}…` : one;
};

/** The parts on the board at the end of step `upto` (from 0; default the last). */
export function partsAtEnd(steps: ToldStep[], upto = steps.length - 1): Part[] {
    const parts = new Map<string, Omit<Part, 'display'>>();
    steps.slice(0, upto + 1).forEach((step, index) => {
        for (const { moves } of step.sentences) {
            for (const move of moves) {
                if (move.type === 'place') parts.set(move.id, { id: move.id, kind: 'thing', name: short(move.name), step: index + 1 });
                else if (move.type === 'write') parts.set(move.id, { id: move.id, kind: 'text', name: short(move.text), step: index + 1 });
                else if (move.type === 'keep') for (const id of move.go) parts.delete(id);
            }
        }
    });
    const list = [...parts.values()];
    const key = (part: Omit<Part, 'display'>) => normalizeWords(part.name) || part.id.toLowerCase();
    const total = new Map<string, number>();
    for (const part of list) total.set(key(part), (total.get(key(part)) ?? 0) + 1);
    const seen = new Map<string, number>();
    return list.map(part => {
        const count = total.get(key(part)) ?? 1;
        const nth = (seen.get(key(part)) ?? 0) + 1;
        seen.set(key(part), nth);
        return { ...part, display: count > 1 ? `${part.name} (${nth} of ${count})` : part.name };
    });
}
