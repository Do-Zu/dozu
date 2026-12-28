import { BadRequest, CodedError } from '@/core/error';
import { formatExcerpts } from '@/services/chat/lessonRetrieval';
import type { LessonSource, LessonUnit } from '@/services/chat/lessonSource';

/**
 * The passage a board is made from (docs/lesson-whiteboard.md, F2 to F4). The web client sends where it is: seconds of
 * the video, or a PDF page with the text the learner selected. Everything is checked here, and the text the provider
 * receives always comes from the lesson itself.
 */

/** F4: a passage is at most 1,000 words. A longer one is refused, never cut. */
export const MAX_PASSAGE_WORDS = 1000;
/** A selection can run over a few pages, not a whole book. */
const MAX_CONTINUED_PAGES = 5;

/** The part of a selection that runs onto a later page, with that page: its words are quoted there. */
export interface ContinuedSelection {
    page: number;
    text: string;
}

export type BoardPassage =
    | { kind: 'video'; start: number; end: number }
    | { kind: 'pdf'; page: number; text?: string; continued?: ContinuedSelection[] };

export const BOARD_KINDS = ['term', 'fits', 'why', 'use', 'auto'] as const;
export type BoardKind = (typeof BOARD_KINDS)[number];

export function parseBoardKind(input: unknown): BoardKind {
    if (typeof input === 'string' && (BOARD_KINDS as readonly string[]).includes(input)) return input as BoardKind;
    throw new BadRequest(`kind must be one of ${BOARD_KINDS.join(', ')}`);
}

/** What the board prompt is told about the difficulty. "A term" answers in the lesson chat and never gets here. */
export function kindPromptOf(kind: BoardKind): string {
    switch (kind) {
        case 'fits':
            return 'How it fits together';
        case 'why':
            return 'Why it works';
        case 'use':
            return 'How to use it';
        default:
            return 'Not sure which kind: choose the one that fits this passage best';
    }
}

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;
const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

export function parsePassage(input: unknown, source: LessonSource): BoardPassage {
    const raw = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;

    if (source.kind === 'video') {
        const { start, end } = raw;
        if (raw.kind !== 'video' || typeof start !== 'number' || typeof end !== 'number' || !Number.isFinite(start) || !Number.isFinite(end)) {
            throw new BadRequest('passage must be { kind: "video", start, end } in seconds');
        }
        if (start < 0 || end < start) throw new BadRequest('The passage must start before it ends');
        return { kind: 'video', start: Math.floor(start), end: Math.floor(end) };
    }

    const { page, text } = raw;
    if (raw.kind !== 'pdf' || typeof page !== 'number' || !Number.isInteger(page) || page < 1) {
        throw new BadRequest('passage must be { kind: "pdf", page, text? } with a page from 1');
    }
    if (text !== undefined && typeof text !== 'string') throw new BadRequest('The selected text must be text');
    const selected = text === undefined ? '' : clean(text);
    const continued = parseContinued(raw.continued, page, selected !== '');
    if (!selected) return { kind: 'pdf', page };
    return continued.length > 0 ? { kind: 'pdf', page, text: selected, continued } : { kind: 'pdf', page, text: selected };
}

/** What a selection said about the pages it runs onto: later pages, in order, each with its own words. */
function parseContinued(input: unknown, page: number, hasText: boolean): ContinuedSelection[] {
    if (input === undefined || input === null) return [];
    if (!Array.isArray(input) || input.length > MAX_CONTINUED_PAGES) throw new BadRequest('continued must be a short list of pages');
    if (!hasText) throw new BadRequest('A selection that goes on to another page needs its first words');
    const pieces: ContinuedSelection[] = [];
    let last = page;
    for (const item of input) {
        const piece = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
        if (typeof piece.page !== 'number' || !Number.isInteger(piece.page) || piece.page <= last) {
            throw new BadRequest('continued pages must come in order, after the first page');
        }
        if (typeof piece.text !== 'string') throw new BadRequest('The selected text must be text');
        last = piece.page;
        const text = clean(piece.text);
        if (text) pieces.push({ page: piece.page, text });
    }
    return pieces;
}

export interface PassageText {
    /** What the provider reads: one `[label] text` line each, as the lesson chat writes them. */
    excerpts: string;
    /** What the quotes of the board are looked for in: the passage, and the line after it that a quote may run into. */
    units: LessonUnit[];
    words: number;
}

const tooLong = () =>
    new CodedError(`A passage is at most ${MAX_PASSAGE_WORDS} words. Select a smaller part.`, 422, 'passage_too_long');

/** The words of the passage, or a refusal when it is not in the lesson or is longer than F4 allows. */
export function readPassage(source: LessonSource, passage: BoardPassage): PassageText {
    if (passage.kind === 'video') {
        const indices = source.units.flatMap((unit, i) => (unit.start !== undefined && Math.floor(unit.start) >= passage.start && Math.floor(unit.start) <= passage.end ? [i] : []));
        if (indices.length === 0) throw new BadRequest('The lesson has no text in that passage');

        const words = indices.reduce((sum, i) => sum + wordCount(source.units[i].text), 0);
        if (words > MAX_PASSAGE_WORDS) throw tooLong();

        const next = source.units[indices[indices.length - 1] + 1];
        return {
            excerpts: formatExcerpts(source, indices),
            units: [...indices.map(i => source.units[i]), ...(next ? [next] : [])],
            words,
        };
    }

    const onPage = source.units.filter(unit => unit.page === passage.page);
    if (onPage.length === 0) throw new BadRequest('The lesson has no text on that page');

    if (passage.text) {
        const pieces = [{ page: passage.page, text: passage.text }, ...(passage.continued ?? [])];
        const words = pieces.reduce((sum, piece) => sum + wordCount(piece.text), 0);
        if (words > MAX_PASSAGE_WORDS) throw tooLong();
        // each page of the selection is labelled with its own page, and its quotes are looked for on every one of them
        const units = pieces.flatMap(piece => {
            const here = source.units.filter(unit => unit.page === piece.page);
            if (here.length === 0) throw new BadRequest('The lesson has no text on that page');
            return here;
        });
        // the selected words must not be able to close the block they are quoted in
        const excerpts = pieces.map(piece => `[p. ${piece.page}] ${piece.text.replace(/<\/?lesson>/gi, ' ')}`).join('\n');
        return { excerpts, units, words };
    }

    const words = onPage.reduce((sum, unit) => sum + wordCount(unit.text), 0);
    if (words > MAX_PASSAGE_WORDS) throw tooLong();
    const indices = source.units.flatMap((unit, i) => (unit.page === passage.page ? [i] : []));
    return { excerpts: formatExcerpts(source, indices), units: onPage, words };
}
