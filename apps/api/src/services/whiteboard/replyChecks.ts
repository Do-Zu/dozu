import type { WhiteboardAnswerCheck, WhiteboardExplanation, WhiteboardObjection } from '@/ai/schemas';
import type { LessonSource } from '@/services/chat/lessonSource';
import { findQuote, normalizeWords } from './boardChecks';

/**
 * Checks of the replies that are not a board: the limits of every reply (docs/lesson-whiteboard.md, "Answering
 * questions"), the quote of an objection the lesson supports, and an explanation check that agrees with itself.
 * Pure, and written as problems for the model to read when they are sent back.
 */

export const MAX_REPLY_SENTENCES = 2;
export const MAX_REPLY_WORDS = 35;

/** Sentences end at . ! ? or … followed by a space or the end, so "3.5" and "e.g." do not count. */
export function countSentences(text: string): number {
    const plain = text.replace(/\b(e\.g|i\.e|etc|vs)\./gi, '$1').trim();
    if (!plain) return 0;
    const ends = plain.match(/[.!?…]+(?=\s|$)/g) ?? [];
    return ends.length + (/[.!?…]\s*$/.test(plain) ? 0 : 1);
}

export const countWords = (text: string): number => text.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).length;

/** The marks of an answer: a place `[12:24]` or `[p. 4]`, a part `[#id]`, general knowledge `[general]`. Not text. */
const MARK = /\[(?:(?:\d{1,2}:)?\d{1,2}:\d{2}|p{1,2}\.?\s*\d{1,5}|#[^\]\s]*|general)\]/gi;

export const stripMarks = (text: string): string => text.replace(MARK, ' ').replace(/\s+/g, ' ').trim();

/** The text with its marks blanked out, every other letter staying where it was. */
export const blankMarks = (text: string): string => text.replace(MARK, mark => ' '.repeat(mark.length));

/** A reply is at most two sentences and 35 words. Marks do not count. */
export function replyProblems(text: string): string[] {
    const reply = stripMarks(text);
    if (!reply) return ['The reply is empty.'];
    const problems: string[] = [];
    const sentences = countSentences(reply);
    const words = countWords(reply);
    if (sentences > MAX_REPLY_SENTENCES) problems.push(`The reply has ${sentences} sentences. It may have at most ${MAX_REPLY_SENTENCES}.`);
    if (words > MAX_REPLY_WORDS) problems.push(`The reply has ${words} words. It may have at most ${MAX_REPLY_WORDS}.`);
    return problems;
}

/** What a learner may type into the empty box: about 200 characters. */
export const LEARNER_ANSWER_MAX = 200;

/** The words the learner typed, tidied and cut at the limit (by letters, never in the middle of one). */
export const prepareLearnerAnswer = (text: string): string => Array.from(text.replace(/\s+/g, ' ').trim()).slice(0, LEARNER_ANSWER_MAX).join('');

/**
 * The check of one typed answer. A reply that does not say "right" must not state the answer, unless the learner wrote
 * those words themselves; an answer with nothing in it is never right. Whether a reply gives the answer away in other words
 * is for a reader to judge: no check can.
 */
/** Words too common to say anything about an idea. */
const COMMON = new Set(
    'that this with from have what when which while where there their they them then than these those about into over under also only more most some such does doing done were been being will would could should because other another each every thing things'.split(' ')
);

/** Words are compared by their first five letters, so "spaced" and "space" are the same word. */
const stemOf = (word: string) => Array.from(word).slice(0, 5).join('');

const contentStems = (text: string): string[] =>
    normalizeWords(stripMarks(text))
        .split(' ')
        .filter(word => Array.from(word).length >= 4 && !COMMON.has(word))
        .map(stemOf);

/**
 * The words of the hidden idea that a reply uses although the learner did not write them and the board does not show
 * them. A reply to an answer that is not right that brings two of these is likely to hand over the missing idea. Crude
 * on purpose: it sees only shared words, so a reply that rewords the idea passes, and readers judge the rest.
 */
export function newIdeaWords(reply: string, idea: string[], known: string[]): string[] {
    const knownStems = new Set(known.flatMap(contentStems));
    const ideaStems = new Set(idea.flatMap(contentStems));
    const found = new Map<string, string>();
    for (const word of normalizeWords(stripMarks(reply)).split(' ')) {
        const stem = stemOf(word);
        if (Array.from(word).length >= 4 && !COMMON.has(word) && ideaStems.has(stem) && !knownStems.has(stem)) found.set(stem, word);
    }
    return [...found.values()];
}

/** A reply that is not right brings this many words of the idea before it counts as handing it over. */
export const MISSING_IDEA_WORDS = 2;

/** An answer of marks alone (`?`, `...`) says nothing: it is never right or partly, whatever the model says. */
export const saysSomething = (text: string): boolean => /[\p{L}\p{N}]/u.test(text);

export function checkAnswerCheck(
    check: WhiteboardAnswerCheck,
    context: {
        answerTitle: string;
        learnerText: string;
        /** The hidden idea, and what the learner sees of the board (question, parts, links): words already known to them. */
        answerIdea?: string[];
        visibleText?: string;
        /** The label of the lesson line that holds the answer (`12:38`, `p. 4`), and how many answers were tried before this one. */
        slotAt?: string;
        tries?: number;
    }
): string[] {
    const problems = replyProblems(check.reply);

    if (!saysSomething(context.learnerText) && check.verdict !== 'not_yet') {
        problems.push('The learner wrote nothing, so the verdict is not_yet. Point at a part or a line of the lesson.');
    }

    const answer = normalizeWords(context.answerTitle);
    const reply = ` ${normalizeWords(stripMarks(check.reply))} `;
    if (check.verdict !== 'right' && answer && reply.includes(` ${answer} `) && !` ${normalizeWords(context.learnerText)} `.includes(` ${answer} `)) {
        problems.push('The reply states the answer. Point at a part or a line instead, and do not use the words of the answer.');
    }

    // a not_yet reply points at the line that holds the answer only once two tries were not right
    if (check.verdict === 'not_yet' && context.slotAt && (context.tries ?? 0) < 2) {
        const place = (label: string) => label.toLowerCase().replace(/[\s.]+/g, '');
        const wanted = place(context.slotAt);
        const pointed = [...check.reply.matchAll(/\[([^\]]{1,12})\]/g)].some(match => place(match[1]) === wanted);
        if (pointed) problems.push(`The reply points at [${context.slotAt}], the line that holds the answer. Point at a part or at another line until the learner has tried twice.`);
    }

    // Vietnamese words are one syllable each, too short and too common to compare: readers judge those replies
    const vietnamese = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(context.learnerText + check.reply);
    if (check.verdict !== 'right' && !vietnamese && context.answerIdea && context.answerIdea.length > 0) {
        const brought = newIdeaWords(check.reply, context.answerIdea, [context.learnerText, context.visibleText ?? '', context.answerTitle]);
        // the title of the box is checked above; here only the idea's own words count
        if (brought.length >= MISSING_IDEA_WORDS) {
            problems.push(
                `The reply brings the missing idea ("${brought.join('", "')}"). Name only what the learner got right, then point at a part or a lesson line, or ask what they meant by something they wrote. Never ask a question whose answer is the missing idea.`
            );
        }
    }
    return problems;
}

/** "I disagree": a supported objection quotes the lesson, a doubted board comes with its correction. */
export function checkObjection(objection: WhiteboardObjection, units: LessonSource['units']): string[] {
    const problems = replyProblems(objection.reply);

    if (objection.verdict === 'supported') {
        if (!objection.quote.trim()) {
            problems.push('The lesson supports the board, so give the exact words of the lesson in quote, with their time or page in at.');
        } else {
            const match = findQuote(objection.quote, objection.at, units);
            if (match === 'none') problems.push(`The quote ("${objection.quote}") is not in the lesson text. Copy the exact words.`);
            if (match === 'elsewhere') problems.push(`The quote is in the lesson, but not at "${objection.at}". Give the time or page of the line that has it.`);
        }
    } else if (!objection.correction.trim()) {
        problems.push('The verdict says the board is wrong or too simple, so say what it should say instead in correction.');
    }
    return problems;
}

/** Every key point judged once, and an outcome the judgements support. */
export function checkExplanation(check: WhiteboardExplanation, keyPointCount: number): string[] {
    const problems = replyProblems(check.reply);
    const numbers = check.points.map(point => point.point).sort((a, b) => a - b);
    const expected = Array.from({ length: keyPointCount }, (_, i) => i + 1);
    if (numbers.length !== expected.length || numbers.some((n, i) => n !== expected[i])) {
        problems.push(`Judge every key point once, numbered 1 to ${keyPointCount}.`);
        return problems;
    }

    const statuses = check.points.map(point => point.status);
    const present = statuses.filter(status => status === 'present').length;
    const wrong = statuses.includes('wrong');
    const allPresent = present === statuses.length;

    if (check.outcome === 'complete' && !allPresent) problems.push('The outcome is complete, but not every key point is present.');
    if (check.outcome === 'one_gap' && (wrong || statuses.length - present !== 1)) {
        problems.push('The outcome is one_gap, so exactly one key point is missing or unsure and none is wrong.');
    }
    if (check.outcome === 'wrong' && !wrong) problems.push('The outcome is wrong, but no key point is marked wrong.');
    if (check.outcome === 'too_vague' && allPresent) problems.push('The outcome is too_vague, but every key point is present.');
    if (allPresent && check.outcome !== 'complete' && check.outcome !== 'shown') {
        problems.push(`Every key point is present, so the outcome is complete, not ${check.outcome}.`);
    }
    return problems;
}
