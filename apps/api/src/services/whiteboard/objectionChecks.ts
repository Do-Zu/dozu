import type { WhiteboardObjection } from '@/ai/schemas';
import type { LessonSource } from '@/services/chat/lessonSource';
import { normalizeForQuote, normalizeWords, parsePlace } from './boardChecks';
import { checkObjection } from './replyChecks';

/**
 * The checks of an objection's reply (docs/lesson-whiteboard.md, "Answering questions"). Besides the format's own
 * (`checkObjection`), while the box is empty the reply, the quote and the correction must not give its answer away:
 * not its words, and not the line that holds it. Pure, and written as problems for the model to read when they are
 * sent back once.
 */

/** What the service knows about the empty box. */
export interface SecretBox {
    answerTitle: string;
    /** The label of the lesson line that holds the answer, and its words. */
    at: string;
    quote: string;
}

/** A quote this short is a word or two, which many lines share: it does not point at the line. */
export const MIN_LINE_QUOTE = 14;

export function checkObjectionSecret(objection: WhiteboardObjection, secret: SecretBox): string[] {
    const problems: string[] = [];
    const answer = normalizeWords(secret.answerTitle);
    const lineQuote = normalizeForQuote(secret.quote);
    const slotPlace = parsePlace(secret.at);

    for (const [where, text] of [
        ['reply', objection.reply],
        ['correction', objection.correction],
    ] as const) {
        if (answer && ` ${normalizeWords(text)} `.includes(` ${answer} `)) {
            problems.push(`The ${where} states the answer of the empty box. The answer is secret until the learner fills the box: leave it out.`);
        }
        if (lineQuote.length >= MIN_LINE_QUOTE && normalizeForQuote(text).includes(lineQuote)) {
            problems.push(`The ${where} repeats the line that holds the answer. Do not quote that line while the box is empty.`);
        }
    }

    const quote = normalizeForQuote(objection.quote);
    const quoted = quote.length >= MIN_LINE_QUOTE && lineQuote.length > 0 && (lineQuote.includes(quote) || quote.includes(lineQuote));
    const place = parsePlace(objection.at);
    const pointed = !!place && !!slotPlace && JSON.stringify(place) === JSON.stringify(slotPlace);
    if (quoted || (pointed && objection.quote.trim())) {
        problems.push('The quote is the line that holds the answer of the empty box. Quote another line, or leave quote and at empty.');
    }
    return problems;
}

/** The format's checks, and while the box is empty the secret's. A supported objection may then go without a quote. */
export function checkObjectionReply(objection: WhiteboardObjection, units: LessonSource['units'], secret: SecretBox | null): string[] {
    const problems = checkObjection(objection, units);
    if (!secret) return problems;
    const needsQuote = problems.filter(problem => !problem.startsWith('The lesson supports the board, so give the exact words'));
    return [...needsQuote, ...checkObjectionSecret(objection, secret)];
}
