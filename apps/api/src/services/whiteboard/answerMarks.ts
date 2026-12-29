/**
 * Reads the marks in a board answer as it streams (docs/lesson-whiteboard.md, "Answers and lit parts"):
 * `[12:24]` and `[p. 4]` for a place in the lesson, `[general]` for general knowledge, and `[#part-id]` to light a
 * part of the board. The places and `[general]` are the lesson chat's marks, read the same way as the web client reads
 * them (`chatMarkdown.utils.ts`). `[#part-id]` is new, is never shown as text, and is dropped when the board has no such
 * part. Any other text in brackets stays text, as it does in the chat.
 */

export type AnswerPart =
    | { type: 'text'; text: string }
    | { type: 'time'; seconds: number; label: string }
    | { type: 'page'; page: number; label: string }
    | { type: 'general' }
    | { type: 'light'; partId: string }
    /** `[show-answer]`: the learner asked outright for the answer, so the app offers its button. Never shown as text. */
    | { type: 'offer' };

export interface AnswerParserOptions {
    /** What the lesson is: a video cites times, a PDF cites pages. */
    kind: 'video' | 'pdf';
    /** The ids of the parts on the board. A mark for any other id is dropped. */
    partIds: string[];
}

/** A mark is short. A bracket that runs longer than this without closing is text. */
const MAX_MARK_LENGTH = 80;

const TIME = String.raw`(?:\d{1,2}:)?\d{1,2}:[0-5]\d`;
const TIME_PART = new RegExp(String.raw`^(${TIME})(?:\s*[-–]\s*${TIME})?$`);
const PAGE_PART = /^(?:p{1,2}\.?|page|pages|trang)?\s*(\d{1,5})(?:\s*[-–]\s*\d{1,5})?$/i;
const PART_MARK = /^#([\w-]{1,40})$/;
/** What a mark that is still being written can look like. */
const HALF_MARK = /^\[(?:#[\w-]*|s(?:h(?:o(?:w(?:-(?:a(?:n(?:s(?:w(?:er?)?)?)?)?)?)?)?)?)?|[\d:,;\s-]*|g(?:e(?:n(?:e(?:r(?:al?)?)?)?)?)?|(?:p{1,2}|pages?|trang)\.?\s*[\d,;\s-]*)$/i;

const secondsOf = (time: string) => time.split(':').reduce((total, part) => total * 60 + Number(part), 0);

/** The chips of one bracket, which may cite several places; `null` when it is not a citation. */
function places(inside: string, kind: AnswerParserOptions['kind']): AnswerPart[] | null {
    const parts = inside.split(/[,;]/).map(part => part.trim());
    if (kind === 'video') {
        const found = parts.map(part => TIME_PART.exec(part));
        return found.every(Boolean) ? found.map((match, i) => ({ type: 'time', seconds: secondsOf(match![1]), label: parts[i] })) : null;
    }
    if (/^(p{1,2}\.|pages?|trang)\s*\d/i.test(parts[0])) {
        const found = parts.map(part => PAGE_PART.exec(part));
        return found.every(Boolean)
            ? found.map((match, i) => ({ type: 'page', page: Number(match![1]), label: parts[i].replace(/^\D+/, '') }))
            : null;
    }
    return null;
}

/** What one bracket means: its parts (none when the mark is dropped), or `null` when it is only text. */
function readMark(inside: string, options: AnswerParserOptions): { parts: AnswerPart[]; removed: boolean } | null {
    if (/^general$/i.test(inside.trim())) return { parts: [{ type: 'general' }], removed: false };

    if (/^show-answer$/i.test(inside.trim())) return { parts: [{ type: 'offer' }], removed: true };

    const mark = PART_MARK.exec(inside.trim());
    if (mark) {
        const partId = options.partIds.find(id => id.toLowerCase() === mark[1].toLowerCase());
        return { parts: partId ? [{ type: 'light', partId }] : [], removed: true };
    }

    const cited = places(inside, options.kind);
    return cited ? { parts: cited, removed: false } : null;
}

export interface AnswerParser {
    /** The parts this chunk completes. A mark cut by the end of the chunk is held back until the next one. */
    push(chunk: string): AnswerPart[];
    /** Ends the answer, also a stopped one. A half-written mark is dropped, other text is given back. */
    end(): AnswerPart[];
}

export function createAnswerParser(options: AnswerParserOptions): AnswerParser {
    let pending = '';
    // a mark was taken out, so one space next to it goes too
    let closeGap = false;

    const addText = (out: AnswerPart[], text: string) => {
        if (closeGap && text) {
            text = text.replace(/^ /, '');
            closeGap = false;
        }
        if (!text) return;
        const last = out[out.length - 1];
        if (last?.type === 'text') last.text += text;
        else out.push({ type: 'text', text });
    };

    return {
        push(chunk) {
            const out: AnswerPart[] = [];
            const input = pending + chunk;
            pending = '';

            let at = 0;
            while (at < input.length) {
                const open = input.indexOf('[', at);
                if (open === -1) {
                    addText(out, input.slice(at));
                    break;
                }
                addText(out, input.slice(at, open));

                const close = input.indexOf(']', open);
                const tail = input.slice(open, close === -1 ? undefined : close + 1);
                const inside = tail.slice(1, -1);
                const open2 = tail.indexOf('[', 1);
                const notAMark = tail.includes('\n') || open2 !== -1 || tail.length > MAX_MARK_LENGTH;

                if (close === -1 && !notAMark) {
                    pending = tail; // may be finished by the next chunk
                    break;
                }

                const mark = close !== -1 && !notAMark ? readMark(inside, options) : null;
                if (!mark) {
                    addText(out, '[');
                    at = open + 1;
                    continue;
                }
                out.push(...mark.parts);
                if (mark.removed) closeGap = true;
                at = close + 1;
            }
            return out;
        },

        end() {
            const out: AnswerPart[] = [];
            const rest = pending;
            pending = '';
            if (rest && !HALF_MARK.test(rest)) addText(out, rest);
            return out;
        },
    };
}

/** The parts of a whole answer. */
export function parseAnswer(text: string, options: AnswerParserOptions): AnswerPart[] {
    const parser = createAnswerParser(options);
    return [...parser.push(text), ...parser.end()];
}

/** What the learner reads: the text, without any mark. */
export const answerText = (parts: AnswerPart[]): string => parts.map(part => (part.type === 'text' ? part.text : '')).join('');

/** The parts to light, in the order the answer mentions them, each once. */
export const litPartIds = (parts: AnswerPart[]): string[] => [
    ...new Set(parts.flatMap(part => (part.type === 'light' ? [part.partId] : []))),
];

/** The text a part is written as when the answer is passed on whole: the marks the web chat reads, none of the board's own. */
export function writeAnswerPart(part: AnswerPart): string {
    switch (part.type) {
        case 'text':
            return part.text;
        case 'time':
            return `[${part.label}]`;
        case 'page':
            return `[p. ${part.label}]`;
        case 'general':
            return '[general]';
        default:
            return '';
    }
}

/** Whether the learner asked for the answer outright and the tutor said so with `[show-answer]`. */
export const offersAnswer = (parts: AnswerPart[]): boolean => parts.some(part => part.type === 'offer');
