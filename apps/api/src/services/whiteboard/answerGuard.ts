import { normalizeForQuote } from './boardChecks';
import { MIN_LINE_QUOTE, type SecretBox } from './objectionChecks';
import { blankMarks } from './replyChecks';

/**
 * Keeps the answer of the empty box out of a reply to a question while it streams: a check of the whole reply would
 * come after the learner had read it. Refused are the words of the box and the whole line that holds the answer, as in
 * an objection's reply. Words that could be the start of either wait until the next words show which way they go.
 * As everywhere, only the same words are caught: a reply that rewords the answer passes.
 */

interface Word {
    at: number;
    end: number;
    text: string;
}

/** The words of a text with where they stand. NFD, so that a half-arrived accented word still matches as a start. */
const wordsOf = (text: string): Word[] =>
    Array.from(blankMarks(text).matchAll(/[\p{L}\p{N}\p{M}]+/gu), match => ({
        at: match.index ?? 0,
        end: (match.index ?? 0) + match[0].length,
        text: match[0].normalize('NFD').toLowerCase(),
    }));

/**
 * Whether the words state the phrase, and where the earliest start of it stands that the next words could still
 * finish. `growing`: the last word may still get more letters.
 */
function findPhrase(words: Word[], phrase: string[], growing: boolean): { stated: boolean; openAt?: number } {
    let openAt: number | undefined;
    for (let i = 0; i < words.length; i++) {
        let same = 0;
        while (same < phrase.length && words[i + same]?.text === phrase[same]) same++;
        const whole = same === phrase.length;
        const reachesEnd = i + same === words.length;
        if (whole && !(growing && reachesEnd)) return { stated: true };

        const halfWord = growing && i + same === words.length - 1 && !whole && phrase[same].startsWith(words[i + same].text);
        if (reachesEnd || halfWord) openAt ??= words[i].at;
    }
    return { stated: false, openAt };
}

export function createAnswerGuard(secret: SecretBox) {
    const phraseOf = (text: string) => wordsOf(text).map(word => word.text);
    const title = phraseOf(secret.answerTitle);
    // a line of a word or two is shared by many lines: stating it says nothing
    const line = normalizeForQuote(secret.quote).length >= MIN_LINE_QUOTE ? phraseOf(secret.quote) : [];
    const phrases = [title, line].filter(phrase => phrase.length > 0);

    let text = '';
    let sent = 0;

    const release = (limit: number): string => {
        const out = text.slice(sent, limit);
        sent = Math.max(sent, limit);
        return out;
    };

    return {
        /** Adds to the reply. Gives the text that may go to the learner now, or `null`: the reply states the answer. */
        push(chunk: string): string | null {
            text += chunk;
            const words = wordsOf(text);
            const growing = words.at(-1)?.end === text.length;
            let limit = text.length;
            for (const phrase of phrases) {
                const found = findPhrase(words, phrase, growing);
                if (found.stated) return null;
                limit = Math.min(limit, found.openAt ?? limit);
            }
            return release(limit);
        },

        /**
         * No more text is coming: gives what was held back, or `null` when the reply ends with the answer. A reply the
         * learner stopped also keeps back a started title, which its next words might have finished.
         */
        end(stopped: boolean): string | null {
            const words = wordsOf(text);
            if (phrases.some(phrase => findPhrase(words, phrase, false).stated)) return null;
            const started = stopped && title.length > 0 ? findPhrase(words, title, true).openAt : undefined;
            return release(started ?? text.length);
        },
    };
}
