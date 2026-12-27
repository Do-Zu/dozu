import type { WhiteboardExplanation, WhiteboardObjection } from '@/ai/schemas';
import type { LessonSource } from '@/services/chat/lessonSource';
import { findQuote } from './boardChecks';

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

/** A reply is at most two sentences and 35 words. Marks are not part of the text it is given. */
export function replyProblems(reply: string): string[] {
    if (!reply.trim()) return ['The reply is empty.'];
    const problems: string[] = [];
    const sentences = countSentences(reply);
    const words = countWords(reply);
    if (sentences > MAX_REPLY_SENTENCES) problems.push(`The reply has ${sentences} sentences. It may have at most ${MAX_REPLY_SENTENCES}.`);
    if (words > MAX_REPLY_WORDS) problems.push(`The reply has ${words} words. It may have at most ${MAX_REPLY_WORDS}.`);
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
