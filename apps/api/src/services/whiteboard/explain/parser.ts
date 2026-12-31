import type { z } from 'zod/v4';
import { describeIssues, explainItemSchema, type ExplainItem } from './format';

/**
 * Reads the text of a reply as it streams. Text chunks go in; each JSON object comes out as soon as its last character
 * has arrived, so the first step can be checked while the model is still writing the next. Raw text that has not been
 * read into an object is never given out.
 *
 * It looks for objects whose braces balance and skips what stands between them (a code fence, a line of chatter), so it
 * does not matter where the model breaks lines or where a chunk ends, even inside a letter with its accent or between
 * the two halves of an emoji. It stops reading at the `end` object.
 */

export type Parsed<T> = { ok: true; value: T } | { ok: false; raw: string; problems: string[] };

export interface ParserEnd {
    /** The closing object arrived: the model says it has written everything. */
    finished: boolean;
    /** The text stopped inside an object: the last one was cut off. */
    cutOff: boolean;
}

/** An object the model meant as part of the format but wrote wrongly says so with its `type`; anything else is chatter. */
const MEANT_AS_OBJECT = /"type"\s*:/;

export function createObjectParser<T extends { type: string }>(schema: z.ZodType<T>, closing: string | undefined) {
    let buffer = '';
    let depth = 0;
    let inString = false;
    let escaped = false;
    let finished = false;

    function read(raw: string): Parsed<T> | undefined {
        let value: unknown;
        try {
            value = JSON.parse(raw);
        } catch {
            return MEANT_AS_OBJECT.test(raw) ? { ok: false, raw, problems: ['An object of the reply is not valid JSON.'] } : undefined;
        }
        const parsed = schema.safeParse(value);
        return parsed.success ? { ok: true, value: parsed.data } : { ok: false, raw, problems: describeIssues(parsed.error) };
    }

    return {
        /** Adds a chunk of the reply and gives the objects it completed, in order. */
        push(chunk: string): Array<Parsed<T>> {
            const out: Array<Parsed<T>> = [];
            for (const char of chunk) {
                if (finished) break;
                if (depth === 0) {
                    if (char !== '{') continue;
                    depth = 1;
                    buffer = char;
                    continue;
                }

                buffer += char;
                if (inString) {
                    if (escaped) escaped = false;
                    else if (char === '\\') escaped = true;
                    else if (char === '"') inString = false;
                } else if (char === '"') inString = true;
                else if (char === '{') depth++;
                else if (char === '}' && --depth === 0) {
                    const item = read(buffer);
                    buffer = '';
                    if (!item) continue;
                    out.push(item);
                    if (closing && item.ok && item.value.type === closing) finished = true;
                }
            }
            return out;
        },

        /** The text is over. */
        end(): ParserEnd {
            return { finished, cutOff: !finished && depth > 0 };
        },
    };
}

/** The parser of an explaining session: plan, steps, final, end. */
export const createExplainParser = () => createObjectParser<ExplainItem>(explainItemSchema, 'end');

