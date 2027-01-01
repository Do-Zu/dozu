import type { WhiteboardBoard, WhiteboardPart } from '@/ai/schemas';
import type { LessonUnit } from '@/services/chat/lessonSource';

/**
 * The checks a board must pass before it is shown (docs/lesson-whiteboard.md, "Checking a board before it is shown").
 * All pure. Each check returns the problems it found, written so the model can fix them when they are sent back.
 */

export type BoardLanguage = 'en' | 'vi';

export interface BoardCheckContext {
    /** The lesson text the board was made from: the passage and the lines around it. */
    units: LessonUnit[];
    /** The language the board was asked for. */
    language: BoardLanguage;
}

/** Where a quote was found. `elsewhere`: in the lesson, but not at the time or page the board gives. */
export type QuoteMatch = 'at' | 'elsewhere' | 'none';

export interface QuoteStats {
    /** Parts that say they come from the lesson. */
    lessonParts: number;
    at: number;
    elsewhere: number;
    none: number;
    /** Parts relabelled "Added by AI". */
    relabelled: number;
}

const MIN_PARTS = 3;
const MAX_PARTS = 7;

/** Compares quotes: keeps letters, digits and accents; drops case, punctuation and spacing. */
export function normalizeForQuote(text: string): string {
    return text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, '');
}

/** Words separated by single spaces, for finding a phrase between word boundaries. */
export function normalizeWords(text: string): string {
    return text
        .normalize('NFC')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
        .trim();
}

export type Place = { seconds: number } | { page: number };

/** A time (`12:24`, `1:02:03`) or a page (`p. 4`, `page 4`, `trang 4`, `4`), with or without brackets. */
export function parsePlace(at: string): Place | null {
    const text = at.trim().replace(/^\[|\]$/g, '').trim();
    const time = /^(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d)$/.exec(text);
    if (time) return { seconds: Number(time[1] ?? 0) * 3600 + Number(time[2]) * 60 + Number(time[3]) };
    const page = /^(?:p{1,2}\.?|pages?|trang)?\s*(\d{1,5})$/i.exec(text);
    return page ? { page: Number(page[1]) } : null;
}

/**
 * A place in the form the page shows it, whatever form the model wrote (`5:03`, `[05:03]`): `05:03`, or `1:02:03` past an hour, as the
 * transcript shows a time, and `p. 4` for a page, as the chip shows it.
 */
export function placeLabel(place: Place): string {
    if ('page' in place) return `p. ${place.page}`;
    const pad = (n: number) => String(n).padStart(2, '0');
    const hours = Math.floor(place.seconds / 3600);
    const rest = `${pad(Math.floor((place.seconds % 3600) / 60))}:${pad(place.seconds % 60)}`;
    return hours > 0 ? `${hours}:${rest}` : rest;
}

/** The text a quote may be at: for a time, that caption line and the next (a quote may run over the break); for a page, the whole page. */
function textAt(place: Place, units: LessonUnit[]): string {
    if ('page' in place) return units.filter(unit => unit.page === place.page).map(unit => unit.text).join(' ');
    return units
        .flatMap((unit, i) => (unit.start !== undefined && Math.floor(unit.start) === place.seconds ? [unit.text, units[i + 1]?.text ?? ''] : []))
        .join(' ');
}

/** Finds the words of a quote in the lesson, at the place the board gives or elsewhere. Ignores case, punctuation and spacing. */
export function findQuote(quote: string, at: string, units: LessonUnit[]): QuoteMatch {
    const wanted = normalizeForQuote(quote);
    if (!wanted) return 'none';

    const place = parsePlace(at);
    if (place && normalizeForQuote(textAt(place, units)).includes(wanted)) return 'at';
    return normalizeForQuote(units.map(unit => unit.text).join(' ')).includes(wanted) ? 'elsewhere' : 'none';
}

const slotOf = (board: WhiteboardBoard): WhiteboardPart | undefined => board.parts.find(part => part.id === board.slotPartId);

/** 1. 3 to 7 parts, one empty box that has a link, one or two points of hidden idea, and a short text for the box. */
export function checkShape(board: WhiteboardBoard): string[] {
    const problems: string[] = [];
    if (board.parts.length < MIN_PARTS || board.parts.length > MAX_PARTS) {
        problems.push(`The board has ${board.parts.length} parts. It needs 3 to 7 parts.`);
    }

    const seen = new Set<string>();
    for (const { id } of board.parts) {
        if (seen.has(id)) problems.push(`Two parts have the same id "${id}". Give every part its own id.`);
        seen.add(id);
    }

    if (!slotOf(board)) {
        problems.push(`The empty box "${board.slotPartId}" is not one of the parts.`);
    } else if (!board.links.some(link => link.from === board.slotPartId || link.to === board.slotPartId)) {
        problems.push('The empty box has no link. Link it to at least one other part.');
    }

    const points = board.answerIdea.filter(point => point.trim());
    if (points.length < 1 || points.length > 2 || points.length !== board.answerIdea.length) {
        problems.push('The idea a right answer must contain needs one or two short points, none of them empty.');
    }
    if (!board.answerTitle.trim()) problems.push('The empty box has no text for the box once it is filled. Give a title of one to four words.');

    return problems;
}

/** 2. Every link joins two parts that exist. */
export function checkLinks(board: WhiteboardBoard): string[] {
    const ids = new Set(board.parts.map(part => part.id));
    return board.links.flatMap(({ from, to }) =>
        [from, to].filter(end => !ids.has(end)).map(end => `A link joins "${from}" and "${to}", but there is no part "${end}".`)
    );
}

/** 3. The text that fills the box does not appear in the question, the parts or the links. */
export function checkAnswerHidden(board: WhiteboardBoard): string[] {
    const answers = [normalizeWords(board.answerTitle)].filter(Boolean);
    if (answers.length === 0) return [];

    // What the learner sees before the box is filled. The empty box shows nothing of its own.
    const shown: Array<[string, string]> = [
        ['question', board.question],
        ...board.parts.filter(part => part.id !== board.slotPartId).map(part => [`part "${part.id}"`, `${part.title} ${part.note}`] as [string, string]),
        ...board.links.map(link => [`link from "${link.from}" to "${link.to}"`, link.label] as [string, string]),
    ];

    return shown
        .filter(([, text]) => answers.some(answer => ` ${normalizeWords(text)} `.includes(` ${answer} `)))
        .map(([where]) => `The ${where} gives the answer away. Say what is needed without naming the answer.`);
}

/** 4. The quote behind the answer is found in the lesson text at the time or page given. */
export function checkQuote(board: WhiteboardBoard, units: LessonUnit[]): string[] {
    const slot = slotOf(board);
    if (!slot) return [];
    if (slot.source !== 'lesson' || !slot.quote.trim()) {
        return ['The empty box has no quote from the lesson. Give the exact words that make the answer true, with their time or page.'];
    }
    const match = findQuote(slot.quote, slot.at, units);
    if (match === 'none') return [`The quote behind the answer ("${slot.quote}") is not in the lesson text. Copy the exact words.`];
    if (match === 'elsewhere') {
        return [`The quote behind the answer is in the lesson, but not at "${slot.at}". Give the time or page of the line that has it.`];
    }
    return [];
}

const placeKey = (part: WhiteboardPart): { kind: 'time' | 'page'; value: number } | undefined => {
    if (part.source !== 'lesson') return undefined;
    const place = parsePlace(part.at);
    if (!place) return undefined;
    return 'page' in place ? { kind: 'page', value: place.page } : { kind: 'time', value: place.seconds };
};

/** 4b. The parts follow the order of the lesson. In a chain of steps, every link also goes on in the lesson. */
export function checkOrder(board: WhiteboardBoard): string[] {
    const problems: string[] = [];
    const located = board.parts.flatMap(part => {
        const key = placeKey(part);
        return key ? [{ part, key }] : [];
    });

    located.forEach(({ part, key }, i) => {
        const before = located[i - 1];
        if (before && before.key.kind === key.kind && key.value < before.key.value) {
            problems.push(
                `Part "${part.id}" (${part.at}) is listed after part "${before.part.id}" (${before.part.at}), but the lesson says it first. List the parts in the order of the lesson.`
            );
        }
    });

    if (board.shape === 'steps') {
        const keyOf = new Map(located.map(({ part, key }) => [part.id, { key, at: part.at }]));
        for (const { from, to } of board.links) {
            const a = keyOf.get(from);
            const b = keyOf.get(to);
            if (a && b && a.key.kind === b.key.kind && b.key.value < a.key.value) {
                problems.push(`The link from "${from}" (${a.at}) to "${to}" (${b.at}) goes back in the lesson. In steps, every link goes on to what the lesson says next.`);
            }
        }
    }
    return problems;
}

/** Share of the words that carry a letter outside ASCII. Vietnamese has many; English, with its technical terms, almost none. */
function accentedShare(text: string): { words: number; share: number } {
    const words = text.match(/\p{L}+/gu) ?? [];
    return { words: words.length, share: words.length === 0 ? 0 : words.filter(word => [...word].some(letter => letter.charCodeAt(0) > 127)).length / words.length };
}

/** Above this share of accented words a text counts as Vietnamese. */
const VIETNAMESE_SHARE = 0.25;
/** Fewer words than this tell nothing about the language. */
const MIN_WORDS_FOR_LANGUAGE = 8;

/** 5. The board is in the requested language. Part titles and lesson quotes are left out: they keep the lesson's own words. */
export function checkLanguage(board: WhiteboardBoard, language: BoardLanguage): string[] {
    const written = [
        board.question,
        ...board.parts.filter(part => part.id !== board.slotPartId).map(part => part.note),
        ...board.answerIdea,
        board.explain.question,
        ...board.explain.keyPoints,
        board.explain.modelAnswer,
    ].join(' ');

    return checkTextLanguage(written, language, 'board');
}

/** The language of what the learner reads, by its share of accented words. `what` names it in the problem ("board", "step"). */
export function checkTextLanguage(written: string, language: BoardLanguage, what: string): string[] {
    const { words, share } = accentedShare(written);
    if (words < MIN_WORDS_FOR_LANGUAGE) return [];

    const found: BoardLanguage = share >= VIETNAMESE_SHARE ? 'vi' : 'en';
    if (found === language) return [];
    const name = { en: 'English', vi: 'Vietnamese' };
    return [`The ${what} is written in ${name[found]}. The language asked for is ${name[language]}. Keep technical terms as the lesson says them and write the rest in ${name[language]}.`];
}

/** Any part that claims the lesson but whose quote is not at its place stays, labelled "Added by AI". The empty box is left as it is: it has its own check. */
export function relabelUnmatched(board: WhiteboardBoard, units: LessonUnit[]): WhiteboardBoard {
    return {
        ...board,
        parts: board.parts.map(part =>
            part.id === board.slotPartId || part.source !== 'lesson' || findQuote(part.quote, part.at, units) === 'at'
                ? part
                : { ...part, source: 'added', at: '', quote: '' }
        ),
    };
}

function countQuotes(board: WhiteboardBoard, units: LessonUnit[], relabelled: WhiteboardBoard): QuoteStats {
    const stats: QuoteStats = { lessonParts: 0, at: 0, elsewhere: 0, none: 0, relabelled: 0 };
    board.parts.forEach((part, i) => {
        if (part.source !== 'lesson') return;
        stats.lessonParts++;
        stats[findQuote(part.quote, part.at, units)]++;
        if (relabelled.parts[i].source !== part.source) stats.relabelled++;
    });
    return stats;
}

/** Runs the six checks. The board it returns has the unmatched parts relabelled; it is only to be shown when `problems` is empty. */
export function verifyBoard(board: WhiteboardBoard, context: BoardCheckContext): { problems: string[]; board: WhiteboardBoard; quotes: QuoteStats } {
    const problems = [
        ...checkShape(board),
        ...checkLinks(board),
        ...checkAnswerHidden(board),
        ...checkQuote(board, context.units),
        ...checkOrder(board),
        ...checkLanguage(board, context.language),
    ];
    const relabelled = relabelUnmatched(board, context.units);
    return { problems, board: relabelled, quotes: countQuotes(board, context.units, relabelled) };
}

/** The check `generate` takes: the problems of the six checks, which go into its one repair attempt. */
export const boardCheck =
    (context: BoardCheckContext) =>
    (board: WhiteboardBoard): string[] =>
        verifyBoard(board, context).problems;
