/**
 * The passage a board is made from, on the page's side (docs/lesson-whiteboard.md, F2 to F4): which transcript lines
 * it covers, how the learner moves it, and what is sent. Lines are the transcript's own; a passage is a run of them.
 */

export interface TranscriptLine {
    startTime: number;
    endTime: number;
    text: string;
}

/** Indices into the transcript, both included. */
export interface LineRange {
    first: number;
    last: number;
}

/** F4: a passage is at most 1,000 words. */
export const MAX_PASSAGE_WORDS = 1000;
/** F2: the passage starts as this many seconds before the current time. */
export const SECONDS_BEFORE = 60;

const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean).length;

const clock = (seconds: number) => {
    const total = Math.max(0, Math.floor(seconds));
    const pad = (n: number) => String(n).padStart(2, '0');
    const hours = Math.floor(total / 3600);
    const rest = `${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
    return hours > 0 ? `${hours}:${rest}` : rest;
};

/** The last line that starts at or before `seconds`, or the first line when the time is before them all. */
function lineAt(lines: TranscriptLine[], seconds: number): number {
    let found = 0;
    lines.forEach((line, i) => {
        if (line.startTime <= seconds) found = i;
    });
    return found;
}

/** F2: the 60 seconds before the current time, widened to whole lines. */
export function startingRange(lines: TranscriptLine[], now: number): LineRange | null {
    if (lines.length === 0) return null;
    const time = Number.isFinite(now) ? Math.max(0, now) : 0;
    return { first: lineAt(lines, time - SECONDS_BEFORE), last: lineAt(lines, time) };
}

export function passageWords(lines: TranscriptLine[], range: LineRange): number {
    return lines.slice(range.first, range.last + 1).reduce((sum, line) => sum + wordsOf(line.text), 0);
}

export const canStartEarlier = (lines: TranscriptLine[], range: LineRange): boolean =>
    range.first > 0 && passageWords(lines, { ...range, first: range.first - 1 }) <= MAX_PASSAGE_WORDS;

export const canEndLater = (lines: TranscriptLine[], range: LineRange): boolean =>
    range.last < lines.length - 1 && passageWords(lines, { ...range, last: range.last + 1 }) <= MAX_PASSAGE_WORDS;

/** "Start earlier" adds one line before the passage. */
export const startEarlier = (lines: TranscriptLine[], range: LineRange): LineRange =>
    canStartEarlier(lines, range) ? { ...range, first: range.first - 1 } : range;

/** "End later" adds one line after the passage. */
export const endLater = (lines: TranscriptLine[], range: LineRange): LineRange =>
    canEndLater(lines, range) ? { ...range, last: range.last + 1 } : range;

/** The lines a selection in the transcript covers: from the line it starts in to the line it ends in. */
export function rangeFromSelection(lines: TranscriptLine[], from: number | null, to: number | null): LineRange | null {
    if (lines.length === 0 || from === null || to === null) return null;
    const [a, b] = from <= to ? [from, to] : [to, from];
    return { first: lineAt(lines, a), last: lineAt(lines, b) };
}

/** How two times are joined in a label: the words of the screen's language, such as `{from} to {to}`. */
export type JoinTimes = (from: string, to: string) => string;
const joinInEnglish: JoinTimes = (from, to) => `${from} to ${to}`;

/** "12:10 to 13:15": from the start of the first line to the end of the last. `join` puts the words of the screen's language between the times. */
export const passageLabel = (lines: TranscriptLine[], range: LineRange, join: JoinTimes = joinInEnglish): string =>
    join(clock(lines[range.first].startTime), clock(lines[range.last].endTime));

export type VideoPassage = { kind: 'video'; start: number; end: number };
/** The words of a selection on a later page than the one it starts on. */
export interface ContinuedSelection {
    page: number;
    text: string;
}
export type PdfPassage = { kind: 'pdf'; page: number; text?: string; continued?: ContinuedSelection[] };
export type BoardPassage = VideoPassage | PdfPassage;

export const videoPassage = (lines: TranscriptLine[], range: LineRange): VideoPassage => ({
    kind: 'video',
    start: Math.floor(lines[range.first].startTime),
    end: Math.floor(lines[range.last].startTime),
});

export function pdfPassage(page: number, selected: string | undefined): PdfPassage {
    const text = (selected ?? '').replace(/\s+/g, ' ').trim();
    return text ? { kind: 'pdf', page, text } : { kind: 'pdf', page };
}

export const selectedWords = (text: string): number => wordsOf(text);

/** The first and last page of a stored PDF passage. */
export const pdfPages = (passage: PdfPassage): { from: number; to: number } => ({
    from: passage.page,
    to: passage.continued?.length ? passage.continued[passage.continued.length - 1].page : passage.page,
});

/** What a selection in a PDF is made of: the words it has on each page, in page order. */
export interface PagePiece {
    page: number;
    text: string;
}

export interface PdfSelection {
    passage: PdfPassage;
    firstPage: number;
    lastPage: number;
    words: number;
}

/**
 * The passage of a selection in a PDF. It belongs to the page it starts on, never the page the viewer counts as current,
 * and what runs onto the next pages travels with its own page so the quotes are found where they are. `pieces` is empty
 * when the pages of the selection are not known: the viewer page and the whole selected text are used then.
 */
export function pdfSelectionPassage(pieces: PagePiece[], viewerPage: number, selected?: string): PdfSelection {
    const found = pieces
        .map((piece) => ({ page: piece.page, text: piece.text.replace(/\s+/g, ' ').trim() }))
        .filter((piece) => piece.text !== '');
    if (found.length === 0) {
        const passage = pdfPassage(viewerPage, selected);
        return { passage, firstPage: viewerPage, lastPage: viewerPage, words: wordsOf(passage.text ?? '') };
    }
    const [first, ...rest] = found;
    const passage: PdfPassage = { kind: 'pdf', page: first.page, text: first.text };
    if (rest.length > 0) passage.continued = rest;
    return {
        passage,
        firstPage: first.page,
        lastPage: found[found.length - 1].page,
        words: found.reduce((sum, piece) => sum + wordsOf(piece.text), 0),
    };
}

/** The lines a stored video passage covers, so the transcript can mark them. `null` for a PDF, or no matching line. */
export function rangeOfPassage(lines: TranscriptLine[], passage: BoardPassage): LineRange | null {
    if (passage.kind !== 'video' || lines.length === 0) return null;
    const first = lines.findIndex((line) => Math.floor(line.startTime) === passage.start);
    const last = lines.findIndex((line) => Math.floor(line.startTime) === passage.end);
    return first === -1 || last === -1 || last < first ? null : { first, last };
}

/** The seconds a time names, written `5:03`, `05:03`, `[05:03]` or `1:02:03`; `null` for anything else (a page of a PDF, no time). */
const secondsOfClock = (text: string): number | null => {
    const found = /^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)$/.exec(text.trim().replace(/^\[|\]$/g, '').trim());
    return found ? Number(found[1] ?? 0) * 3600 + Number(found[2]) * 60 + Number(found[3]) : null;
};

/** The one line of the lesson that starts at the time a sentence of an explanation names ("12:38", as the transcript shows it). `null` when none does, and for a page of a PDF. */
export function lineAtClock(lines: TranscriptLine[], at: string): LineRange | null {
    if (!at) return null;
    const seconds = secondsOfClock(at);
    if (seconds === null) return null;
    const i = lines.findIndex((line) => Math.floor(line.startTime) === seconds);
    return i === -1 ? null : { first: i, last: i };
}

/** "12:10 to 13:15" for a stored video passage: from its first line to the end of its last, or from its two start times when the lines are not at hand. */
export function storedVideoLabel(lines: TranscriptLine[], passage: VideoPassage, join: JoinTimes = joinInEnglish): string {
    const range = rangeOfPassage(lines, passage);
    return range ? passageLabel(lines, range, join) : join(clock(passage.start), clock(passage.end));
}
