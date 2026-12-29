/**
 * A board reply as the page shows it. The Local Service writes `[#part-id]` after the name of a part, to light it,
 * and `[show-answer]` when the learner asked for the answer outright. It reads both and sends them as events, so a
 * reply normally has neither; this is the safety net, because a mark is never shown as text. Everything else, the
 * places such as `[12:24]` and `[general]`, is read by the chat's own reader.
 */
const PART_MARK = /\s?\[#[\w-]{1,40}\]/g;
const OFFER_MARK = /\s?\[show-answer\]/gi;

export const stripPartMarks = (text: string): string => text.replace(PART_MARK, '').replace(OFFER_MARK, '');

export interface ReplySegment {
    /** General knowledge, "not from this lesson". */
    general: boolean;
    text: string;
}

const GENERAL_MARK = /\[general\]\s*/gi;

/**
 * Splits a reply where a `[general]` mark starts a stretch of general knowledge. The stretch runs to the end of its
 * sentence. The mark itself is never part of the text.
 */
export function splitReply(text: string): ReplySegment[] {
    const clean = stripPartMarks(text);
    const out: ReplySegment[] = [];
    const push = (general: boolean, part: string) => {
        const trimmed = part.trim();
        if (trimmed) out.push({ general, text: trimmed });
    };

    let rest = clean;
    for (;;) {
        GENERAL_MARK.lastIndex = 0;
        const found = GENERAL_MARK.exec(rest);
        if (!found) {
            push(false, rest);
            break;
        }
        push(false, rest.slice(0, found.index));
        const after = rest.slice(found.index + found[0].length);
        // the stretch ends where its sentence does, or where the next `[general]` begins
        const end = /[.!?…](?=\s|$)|\n/.exec(after);
        const stop = end ? end.index + (end[0] === '\n' ? 0 : 1) : after.length;
        push(true, after.slice(0, stop));
        rest = after.slice(stop);
    }
    return out;
}

/** The parts the latest answer lit: the one being written, else the last one kept. They stay lit until the next question. */
export function latestLit(messages: readonly { role: string; lit?: string[] }[], writing: { lit: string[] } | null): string[] {
    if (writing) return writing.lit;
    for (let i = messages.length - 1; i >= 0; i -= 1) if (messages[i].role === 'tutor') return messages[i].lit ?? [];
    return [];
}
