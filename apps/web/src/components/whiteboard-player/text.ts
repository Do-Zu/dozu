/**
 * Sizes of text, without a browser. The layout is pure, so it cannot measure; it estimates, on the safe side, and the
 * nodes are drawn with room to spare. (The check in the browser compares the estimate with the real text.)
 */

/** The font sizes of the board in board units. At the smallest zoom of the tutor's camera a unit is at least 14/16 of a pixel, so none shows smaller than 14 px. */
export const FONT = { name: 18, body: 16, big: 32 } as const;
export const LINE = { name: 24, body: 22, big: 42 } as const;
/** The least zoom at which the tutor's camera shows the board, so that the smallest text (FONT.body) is at least 14 px on screen. */
export const MIN_TEXT_PX = 14;
export const MIN_ZOOM = MIN_TEXT_PX / FONT.body;

const isUpper = (ch: string): boolean => ch !== ch.toLowerCase() && ch === ch.toUpperCase();

/** The width of one character, in em. */
const em = (ch: string): number => {
    if (/[iIl1j.,:;!|'’ ]/.test(ch)) return 0.32;
    if (/[ftr()\-]/.test(ch)) return 0.4;
    if (/[mwMW@]/.test(ch)) return 0.88;
    if (/[0-9]/.test(ch)) return 0.6;
    if (isUpper(ch)) return 0.7;
    return 0.58;
};

/** An estimate of the width of a text on one line, a little over. */
export const textWidth = (text: string, size: number, bold = false): number => {
    let sum = 0;
    for (const ch of Array.from(text)) sum += em(ch);
    return Math.ceil(sum * size * (bold ? 1.07 : 1.03));
};

/** The text cut into lines no wider than `maxWidth` (a word wider than that stays alone on its line). */
export const wrapText = (text: string, maxWidth: number, size: number, bold = false): string[] => {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
        const next = line ? `${line} ${word}` : word;
        if (line && textWidth(next, size, bold) > maxWidth) {
            lines.push(line);
            line = word;
        } else line = next;
    }
    if (line) lines.push(line);
    return lines;
};

export interface Block {
    lines: string[];
    w: number;
    h: number;
}

export const textBlock = (text: string, maxWidth: number, size: number, lineHeight: number, bold = false): Block => {
    const lines = wrapText(text, maxWidth, size, bold);
    const w = lines.reduce((m, l) => Math.max(m, textWidth(l, size, bold)), 0);
    return { lines, w, h: lines.length * lineHeight };
};
