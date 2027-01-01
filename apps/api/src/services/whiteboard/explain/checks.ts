import type { LessonUnit } from '@/services/chat/lessonSource';
import { checkTextLanguage, findQuote, normalizeForQuote, normalizeWords, parsePlace, placeLabel, type BoardLanguage } from '../boardChecks';
import { SHAPES, stepNames, type ExplainPlan, type ExplainStep, type Move, type Sentence } from './format';

/**
 * The checks of "Checks in code" (docs/whiteboard-explain-test.md), all pure. Each returns the problems it found, written
 * so that the model can fix them when they are sent back. A running board state lets a move be checked against what is
 * on the board when its sentence comes. A quote that is not in the lesson at its place is not a problem: the sentence is
 * relabelled "Added by AI", and counted.
 */

export interface ExplainCheckContext {
    /** The lesson text the session is made from: the passage and the lines around it. */
    units: LessonUnit[];
    /** The language the session was asked for. */
    language: BoardLanguage;
}

/** One thing on the board. `text` is written text, which a mark can highlight; `thing` is a placed shape or icon. */
export interface BoardItem {
    kind: 'thing' | 'text';
    /** The name of a thing, or the written words. */
    label: string;
}

export type BoardState = ReadonlyMap<string, BoardItem>;

export const emptyBoard = (): BoardState => new Map();

/** At most this many problems go back to the model: more only hides the first ones. */
const MAX_PROBLEMS = 10;

const blank = (text: string) => !text.trim();
const ID_SHAPE = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;
const MIN_PICTURE_WORDS = 2;
const MAX_PICTURE_WORDS = 5;

/** A symbol that a voice reads out, or markdown. (Copied from `guidedChecks.ts`, where it is not exported.) */
const SYMBOLS = /[*#_~|<>=+^{}\\]|->|=>|[→←⇒≈≠×÷√∑]|`/u;
/** Pointing at a picture or the screen, which a listener cannot see. (Copied from `guidedChecks.ts`.) */
const POINTING =
    /\bas (?:shown|seen|illustrated)\b|\b(?:in|on) (?:the|this) (?:picture|diagram|image|figure|screen|slide|chart|board)\b|\bthis one\b|\bthe diagram\b|\blook at (?:the|this) (?:picture|diagram|figure)\b|\b(?:shown|seen|mentioned|described) (?:above|below)\b|\b(?:above|below),? (?:we|you)\b|như hình|trong hình|hình (?:trên|dưới|bên)|trên màn hình|như (?:đã )?(?:thấy|chỉ ra|nói|nêu) (?:ở )?(?:trên|đây)|sơ đồ (?:trên|dưới)|(?:ở|như) (?:trên|dưới) đây|đã nói ở trên/iu;
/** A list in spoken words: a line break, or a bullet or number at the start of a line. */
const LIST = /\n|^\s*(?:[-•–—*]|\d+[.)])\s/u;

/** The words a voice reads for one sentence, checked for what a voice reads badly. */
export function checkSpoken(say: string, where: string): string[] {
    const problems: string[] = [];
    const symbol = SYMBOLS.exec(say);
    if (symbol) problems.push(`${where} uses a symbol or markdown ("${symbol[0]}") that a voice reads badly. Write it in words as it would be said aloud, and put formulas in a write move.`);
    if (LIST.test(say)) problems.push(`${where} is a list or has a line break. A spoken sentence is plain words in one line.`);
    if (POINTING.test(say)) problems.push(`${where} points at a picture, the screen or something said "above" ("as shown", "this one"). A listener sees nothing: say what each thing is.`);
    return problems;
}

const countWords = (text: string) => (text.match(/[\p{L}\p{N}]+/gu) ?? []).length;

/** Words said in a step, by sentence. */
export const spokenWords = (step: Pick<ExplainStep, 'sentences'>) => step.sentences.map(sentence => countWords(sentence.say));

/** Whether `words` stand in `text` as whole words, ignoring case, punctuation and spacing (a formula also matches letter for letter). */
export function wordsAreIn(words: string, text: string): boolean {
    if (blank(words) || blank(text)) return false;
    if (text.includes(words)) return true;
    const wanted = normalizeWords(words);
    if (wanted && ` ${normalizeWords(text)} `.includes(` ${wanted} `)) return true;
    const compact = normalizeForQuote(words);
    return compact.length >= 2 && normalizeForQuote(text).includes(compact);
}

function checkPlace(move: Extract<Move, { type: 'place' }>, board: Map<string, BoardItem>, at: string): string[] {
    const problems: string[] = [];
    if (!ID_SHAPE.test(move.id)) problems.push(`${at}: the new id "${move.id}" must be one short word of letters and digits, with no spaces.`);
    else if (board.has(move.id)) problems.push(`${at}: the id "${move.id}" is already on the board. A place move needs a new id.`);
    if (blank(move.name)) problems.push(`${at}: the place move has no name.`);
    if (!(SHAPES as readonly string[]).includes(move.shape)) problems.push(`${at}: the shape "${move.shape}" is not one of ${SHAPES.join(', ')}.`);
    else if (move.shape === 'icon' && blank(move.icon)) problems.push(`${at}: the shape is "icon" but no icon is named.`);
    if (problems.length === 0) board.set(move.id, { kind: 'thing', label: move.name });
    return problems;
}

function checkWrite(move: Extract<Move, { type: 'write' }>, board: Map<string, BoardItem>, at: string): string[] {
    const problems: string[] = [];
    if (!ID_SHAPE.test(move.id)) problems.push(`${at}: the new id "${move.id}" must be one short word of letters and digits, with no spaces.`);
    else if (board.has(move.id)) problems.push(`${at}: the id "${move.id}" is already on the board. A write move needs a new id.`);
    if (blank(move.text)) problems.push(`${at}: the write move has no text.`);
    if (problems.length === 0) board.set(move.id, { kind: 'text', label: move.text });
    return problems;
}

/** The things a move names must be on the board already. */
function known(board: BoardState, ids: string[], at: string, role: string): string[] {
    return ids.filter(id => !board.has(id)).map(id => `${at}: ${role} "${id}" is not on the board yet. A move can only use things that an earlier move placed or wrote${board.size > 0 ? `; on the board now: ${[...board.keys()].join(', ')}` : '; the board is empty now'}.`);
}

/** The problems of one move, and the board after it (the board only grows). */
function applyMove(move: Move, board: Map<string, BoardItem>, at: string, pictureMoves: { count: number }): string[] {
    switch (move.type) {
        case 'place':
            return checkPlace(move, board, at);
        case 'write':
            return checkWrite(move, board, at);
        case 'connect': {
            const problems = known(board, [move.from], at, 'the start').concat(known(board, [move.to], at, 'the end'));
            if (move.from === move.to) problems.push(`${at}: a connect move joins two different things.`);
            if (blank(move.label)) problems.push(`${at}: the connect move has no label for the arrow.`);
            if (blank(move.reads)) problems.push(`${at}: the connect move has no "reads": the whole short statement the arrow makes, from its first end to its second. Write it first, and drop the arrow if it is not true or not what the sentence says.`);
            return problems;
        }
        case 'send': {
            const problems = known(board, [move.from], at, 'the sender').concat(known(board, [move.to], at, 'the receiver'));
            if (move.from === move.to) problems.push(`${at}: a send move goes from one thing to a different one.`);
            if (blank(move.what)) problems.push(`${at}: the send move does not say what travels.`);
            return problems;
        }
        case 'search': {
            const problems = known(board, move.through, at, 'a searched thing');
            if (move.through.length < 2) problems.push(`${at}: a search looks through at least two things.`);
            if (new Set(move.through).size !== move.through.length) problems.push(`${at}: a search lists the same thing twice.`);
            if (!blank(move.found) && !move.through.includes(move.found)) problems.push(`${at}: the one that fits ("${move.found}") is not among the things looked through. Name one of them, or leave it empty when none fits.`);
            return problems;
        }
        case 'keep': {
            const problems = known(board, [...move.stay, ...move.go], at, 'a thing');
            if (move.stay.length === 0 || move.go.length === 0) problems.push(`${at}: a keep move needs at least one thing that stays and one that goes.`);
            if (move.stay.some(id => move.go.includes(id))) problems.push(`${at}: a thing cannot both stay and go.`);
            return problems;
        }
        case 'compare': {
            const problems = known(board, [move.a, move.b], at, 'a compared thing');
            if (move.a === move.b) problems.push(`${at}: a compare move sets two different things side by side.`);
            if (blank(move.on) || blank(move.aShows) || blank(move.bShows)) problems.push(`${at}: a compare move needs the point it compares on and what each side shows.`);
            return problems;
        }
        case 'mark': {
            const item = board.get(move.id);
            if (!item) return known(board, [move.id], at, 'the text to mark');
            if (item.kind !== 'text') return [`${at}: "${move.id}" is a shape, not written text. A mark highlights words that a write move wrote earlier.`];
            if (!wordsAreIn(move.words, item.label)) return [`${at}: the words to mark ("${move.words}") are not in the text "${move.id}" ("${item.label}"). Copy the words from that text.`];
            return [];
        }
        case 'picture': {
            const problems = known(board, [move.of], at, 'the thing the picture belongs to');
            pictureMoves.count++;
            if (pictureMoves.count > 1) problems.push(`${at}: a step has at most one picture move.`);
            if (move.words.length < MIN_PICTURE_WORDS || move.words.length > MAX_PICTURE_WORDS || move.words.some(blank)) {
                problems.push(`${at}: the picture move has ${move.words.length} search words. It needs ${MIN_PICTURE_WORDS} to ${MAX_PICTURE_WORDS}, none of them empty.`);
            }
            if (blank(move.shows)) problems.push(`${at}: the picture move does not say what the picture must show.`);
            return problems;
        }
    }
}

/** A quoted example longer than this is not a short example: it counts as written text. */
const MAX_QUOTED_WORDS = 15;
const QUOTED = /"([^"]*)"|\u201c([^\u201d]*)\u201d|\u00ab([^\u00bb]*)\u00bb/g;

/**
 * Short examples in quotation marks keep the language they are in: an English grammar lesson for Vietnamese learners says
 * "She goes to school every day" inside Vietnamese sentences. The language check (which counts accented words, and which is
 * the app's own) would read a step full of such examples as English, so the quoted examples are left out of what it reads.
 */
export function withoutQuotedExamples(text: string): string {
    return text.replace(QUOTED, (whole, straight?: string, curly?: string, angle?: string) => {
        const inner = straight ?? curly ?? angle ?? '';
        return (inner.match(/\p{L}+/gu) ?? []).length <= MAX_QUOTED_WORDS ? ' ' : whole;
    });
}

/** The language of what the learner hears, as the app checks it, without the short examples in quotation marks. */
export const languageProblems = (written: string, language: BoardLanguage, what: string): string[] => checkTextLanguage(withoutQuotedExamples(written), language, what);

/** The plan: a title, steps with their own names and board pictures, and what must be decided before any step is written. */
export function checkPlan(plan: ExplainPlan, context: ExplainCheckContext): string[] {
    const problems: string[] = [];
    if (blank(plan.title)) problems.push('The plan has no title.');
    if (plan.better === 'board') {
        const names = stepNames(plan);
        const count = names.length;
        if (count === 0) problems.push('The plan names no steps. Name every step, in order.');
        if (names.some(blank)) problems.push('A step name in the plan is empty.');
        const normalized = names.map(normalizeWords);
        if (new Set(normalized).size !== normalized.length) problems.push('Two steps in the plan have the same name. Give every step its own name.');
        if (plan.steps.some(step => blank(step.board))) problems.push('Every step in the plan needs its "board": a few words on what the board looks like at the end of that step.');

        const inRange = (step: number) => Number.isInteger(step) && step >= 1 && step <= count;
        if (!plan.reason || blank(plan.reason.say)) problems.push('The plan has no "reason": the one sentence that answers the learner\'s confusion, and the step that says it.');
        else if (!inRange(plan.reason.step)) problems.push(`The plan's reason says it is in step ${plan.reason.step}, but the plan has steps 1 to ${count}.`);
        for (const item of plan.introduce) {
            if (blank(item.word) || blank(item.is)) problems.push('An item of "introduce" needs the word and a few words saying what it is.');
            else if (!inRange(item.step)) problems.push(`"${item.word}" is to be introduced in step ${item.step}, but the plan has steps 1 to ${count}.`);
        }
        if (!plan.ending || blank(plan.ending.case) || blank(plan.ending.differs)) problems.push('The plan has no "ending": the new case the final question will use, and what is different in it from everything the steps will tell.');
        const pictureSteps = plan.pictures.map(picture => picture.step);
        if (plan.pictures.some(picture => blank(picture.of) || !inRange(picture.step))) problems.push(`A planned picture needs the real thing and a step from 1 to ${count}.`);
        if (new Set(pictureSteps).size !== pictureSteps.length) problems.push('A step has at most one picture.');
    }
    problems.push(...languageProblems([plan.title, ...stepNames(plan)].join(' '), context.language, 'plan'));
    return problems.slice(0, MAX_PROBLEMS);
}

export interface StepProgress {
    plan: ExplainPlan;
    /** The place of this step in the plan: the first step is 0. */
    index: number;
    /** The board as the earlier steps left it. */
    board: BoardState;
    /** The words said in the earlier steps. */
    earlier?: string[];
}

export interface StepChecked {
    problems: string[];
    /** The step with its unmatched quotes relabelled "Added by AI". */
    step: ExplainStep;
    /** The board after this step, only to be used when `problems` is empty. */
    board: BoardState;
    /** Sentences that said they came from the lesson and were relabelled. */
    relabelled: number;
    /** Small slips mended in place of a redo (see `repairStep`). */
    repairs: number;
}

/** Checks one step: its shape, its name against the plan, every move against the board, quotes, language, and what is said. */
export function checkStep(written: ExplainStep, progress: StepProgress, context: ExplainCheckContext): StepChecked {
    const { plan, index } = progress;
    const { step, repairs } = repairStep(written);
    const board = new Map(progress.board);
    const problems: string[] = [];

    const expected = stepNames(plan)[index];
    if (expected === undefined) {
        problems.push(`The plan names ${plan.steps.length} steps and this is a step more. Write only the steps of the plan, then the final object.`);
    } else if (normalizeWords(step.name) !== normalizeWords(expected)) {
        problems.push(`This is step ${index + 1} of the plan, "${expected}", but the step is named "${step.name}". Use the name from the plan.`);
    }
    if (step.sentences.length === 0) problems.push('The step has no sentences. A step has the sentences to say, each with one move.');

    const pictureMoves = { count: 0 };
    let relabelled = 0;
    const sentences: Sentence[] = step.sentences.map((sentence, i) => {
        const at = `Sentence ${i + 1} of step "${step.name}"`;
        if (blank(sentence.say)) problems.push(`${at} has no words to say.`);
        problems.push(...checkSpoken(sentence.say, at));
        problems.push(...applyMove(sentence.move, board, at, pictureMoves));

        if (sentence.source === 'lesson' && findQuote(sentence.quote, sentence.at, context.units) !== 'at') {
            relabelled++;
            return { ...sentence, source: 'added', at: '', quote: '' };
        }
        // the quote was found at the place, so the place is one the page can show: in the form the transcript (or the page chip) shows
        const place = parsePlace(sentence.at);
        return sentence.source === 'lesson' && place ? { ...sentence, at: placeLabel(place) } : sentence;
    });
    problems.push(...checkIntroduced(step, progress));

    if (plan.pictures.some(picture => picture.step === index + 1) && pictureMoves.count === 0) {
        const planned = plan.pictures.find(picture => picture.step === index + 1)!;
        problems.push(`The plan has a picture in this step ("${planned.of}"). Add one sentence whose move is the picture, with its search words and what it must show.`);
    }
    problems.push(...languageProblems([step.name, ...step.sentences.map(sentence => sentence.say)].join(' '), context.language, 'step'));

    return { problems: problems.slice(0, MAX_PROBLEMS), step: { ...step, sentences }, board, relabelled, repairs };
}

/**
 * What the plan said to introduce: each word is first said in the step that introduces it, and in no sentence before.
 * Both are certain from the text: the plan says where, the sentences are there.
 */
function checkIntroduced(step: ExplainStep, progress: StepProgress): string[] {
    const { plan, index } = progress;
    const problems: string[] = [];
    const earlier = progress.earlier ?? [];
    for (const item of plan.introduce) {
        if (blank(item.word)) continue;
        const number = item.step;
        if (number === index + 1) {
            const before = earlier.find(said => saysWord(item.word, said));
            if (before !== undefined) problems.push(`"${item.word}" was already used before step ${number} ("${before.slice(0, 70)}"). Introduce a thing in the step where the plan introduces it, and use its word in no sentence before.`);
            else if (!step.sentences.some(sentence => saysWord(item.word, sentence.say))) problems.push(`Step ${number} must introduce "${item.word}" (${item.is}), but no sentence of it says "${item.word}". Say what it is, using that word.`);
        } else if (number > index + 1) {
            const used = step.sentences.findIndex(sentence => saysWord(item.word, sentence.say));
            if (used >= 0) problems.push(`Sentence ${used + 1} of step "${step.name}" uses "${item.word}" before step ${number}, where the plan introduces it. Introduce it here, or leave it out of this step.`);
        }
    }
    return problems;
}

/** How much of a sentence's words (as a share, from 0 to 1) stands in another text, as whole words, in any case. */
export function shareOfWordsIn(sentence: string, text: string): number {
    const wanted = new Set(normalizeWords(sentence).split(' ').filter(Boolean));
    if (wanted.size === 0) return 0;
    const have = new Set(normalizeWords(text).split(' ').filter(Boolean));
    return [...wanted].filter(word => have.has(word)).length / wanted.size;
}

/** Whether `word` is said in `text` as whole words, ignoring case and punctuation (never as part of a longer word). */
export function saysWord(word: string, text: string): boolean {
    const wanted = normalizeWords(word);
    return wanted !== '' && ` ${normalizeWords(text)} `.includes(` ${wanted} `);
}

/** An underscore between two letters or digits is how a name from code is written (`add_item`); said aloud it is a space. */
const CODE_NAME_UNDERSCORE = /(?<=[\p{L}\p{N}])_(?=[\p{L}\p{N}])/gu;

/** The words of a spoken sentence with the underscores of code names written as spaces, and whether it changed. */
export function mendSpoken(text: string): { text: string; repaired: boolean } {
    const mended = text.replace(CODE_NAME_UNDERSCORE, ' ');
    return { text: mended, repaired: mended !== text };
}

/** A word that stands as an id: letters and digits without accents, spaces and the like as underscores. */
function fixId(id: string): string {
    if (ID_SHAPE.test(id)) return id;
    const plain = id
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .trim()
        .replace(/[\s.]+/g, '_')
        .replace(/[^A-Za-z0-9_-]/g, '');
    if (plain === '') return id;
    return (/^[A-Za-z]/.test(plain) ? plain : `x${plain}`).slice(0, 32);
}

/**
 * Small slips whose meaning is certain are mended here, in place of a redo: an id with a space or an accent (written the
 * same way everywhere it is used), a shape that is not one of the nine (a box is drawn), an icon with no name (a box).
 * Counted, so the record says how many there were.
 */
export function repairStep(step: ExplainStep): { step: ExplainStep; repairs: number } {
    let repairs = 0;
    const id = (value: string) => {
        const fixed = fixId(value);
        if (fixed !== value) repairs++;
        return fixed;
    };
    const ids = (values: string[]) => values.map(id);
    const sentences = step.sentences.map((sentence): Sentence => {
        const spoken = mendSpoken(sentence.say);
        if (spoken.repaired) repairs++;
        return mendMove({ ...sentence, say: spoken.text });
    });
    function mendMove(sentence: Sentence): Sentence {
        const move = sentence.move;
        switch (move.type) {
            case 'place': {
                const shape = SHAPES.find(candidate => candidate === move.shape.trim().toLowerCase());
                const fixed = shape === undefined || (shape === 'icon' && blank(move.icon)) ? 'box' : shape;
                if (fixed !== move.shape) repairs++;
                return { ...sentence, move: { ...move, id: id(move.id), shape: fixed } };
            }
            case 'write':
            case 'mark':
                return { ...sentence, move: { ...move, id: id(move.id) } };
            case 'connect':
            case 'send':
                return { ...sentence, move: { ...move, from: id(move.from), to: id(move.to) } };
            case 'search':
                return { ...sentence, move: { ...move, through: ids(move.through), found: blank(move.found) ? move.found : id(move.found) } };
            case 'keep':
                return { ...sentence, move: { ...move, stay: ids(move.stay), go: ids(move.go) } };
            case 'compare':
                return { ...sentence, move: { ...move, a: id(move.a), b: id(move.b) } };
            case 'picture':
                return { ...sentence, move: { ...move, of: id(move.of) } };
        }
    }
    return { step: { ...step, sentences }, repairs };
}

/** The steps written against the steps named. Used when the model says it is finished. */
export function checkComplete(plan: ExplainPlan, stepsWritten: number): string[] {
    if (stepsWritten === plan.steps.length) return [];
    return [`The plan names ${plan.steps.length} steps but ${stepsWritten} were written. Write every step of the plan, in order, before the final object.`];
}
