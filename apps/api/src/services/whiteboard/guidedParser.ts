import { describeIssues } from '@/ai/structured';
import { guidedItemSchema, type GuidedFinal, type GuidedStep } from './guidedFormat';

/**
 * Reads the text of a guided session as it streams (the format is in `guidedFormat.ts`). Text chunks go in; each
 * object comes out as soon as its last character has arrived, so the first step can be checked and shown while the
 * model is still writing the next. Raw text that has not been read into an object is never given out.
 *
 * It looks for objects whose braces balance and skips what stands between them (a code fence, a line of chatter), so
 * it does not matter where the model breaks lines or where a chunk ends, even inside a letter with its accent. It
 * stops reading at the `end` object.
 */

export type GuidedParsed =
    | { ok: true; value: GuidedFinal | GuidedStep | { type: 'end' } }
    | { ok: false; raw: string; problems: string[] };

export interface GuidedParserEnd {
    /** The `end` object arrived: the model says it has written everything. */
    finished: boolean;
    /** The text stopped inside an object: the last step was cut off. */
    cutOff: boolean;
}

/** An object the model meant as part of the format but wrote wrongly says so with its `type`; anything else is chatter. */
const MEANT_AS_OBJECT = /"type"\s*:/;

function read(raw: string): GuidedParsed | undefined {
    let value: unknown;
    try {
        value = JSON.parse(raw);
    } catch {
        return MEANT_AS_OBJECT.test(raw) ? { ok: false, raw, problems: ['An object of the reply is not valid JSON.'] } : undefined;
    }
    const parsed = guidedItemSchema.safeParse(value);
    return parsed.success ? { ok: true, value: parsed.data } : { ok: false, raw, problems: describeIssues(parsed.error) };
}

export function createGuidedParser() {
    let buffer = '';
    let depth = 0;
    let inString = false;
    let escaped = false;
    let finished = false;

    return {
        /** Adds a chunk of the reply and gives the objects it completed, in order. */
        push(chunk: string): GuidedParsed[] {
            const out: GuidedParsed[] = [];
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
                    if (item.ok && item.value.type === 'end') finished = true;
                }
            }
            return out;
        },

        /** The text is over. */
        end(): GuidedParserEnd {
            return { finished, cutOff: !finished && depth > 0 };
        },
    };
}
