import { LessonChatSourceKind } from '../types/lessonChat.type';

/**
 * The little Markdown a chat reply uses (paragraphs, lists, bold, italic, code), plus its citations: `[03:28]` in a
 * video, `[p. 4]` in a PDF, and `[general]` in front of a paragraph that is not from the lesson. Anything else stays
 * as text; no HTML is ever produced.
 */

export type ChatInline =
    | { type: 'text' | 'code'; text: string }
    | { type: 'bold' | 'italic'; children: ChatInline[] }
    | { type: 'time'; seconds: number; label: string }
    | { type: 'page'; page: number; label: string };

export type ChatBlock =
    | { type: 'paragraph'; general: boolean; lines: ChatInline[][] }
    | { type: 'list'; general: boolean; ordered: boolean; start: number; items: ChatInline[][] }
    | { type: 'code'; text: string };

const GENERAL = /^(\*\*|__)?\s*\[general\]\s*(\*\*|__)?:?\s*/i;
const INLINE = /(\*\*[^*\n]+(?:\*(?!\*)[^*\n]*)*\*\*|`[^`\n]+`|\*(?![\s*])[^*\n]*[^\s*]\*|\[[^[\]\n]{1,80}\])/;
const TIME = String.raw`(?:\d{1,2}:)?\d{1,2}:[0-5]\d`;
const TIME_PART = new RegExp(String.raw`^(${TIME})(?:\s*[-–]\s*${TIME})?$`);
const PAGE_PART = /^(?:p{1,2}\.?|page|pages|trang)?\s*(\d{1,5})(?:\s*[-–]\s*\d{1,5})?$/i;

/** `03:28`, or `1:02:03` past an hour, as the replies cite them. */
export function formatVideoTime(seconds: number): string {
    const total = Math.max(0, Math.floor(seconds));
    const pad = (n: number) => String(n).padStart(2, '0');
    const hours = Math.floor(total / 3600);
    const rest = `${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
    return hours > 0 ? `${hours}:${rest}` : rest;
}

const secondsOf = (time: string) => time.split(':').reduce((total, part) => total * 60 + Number(part), 0);

/** The chips of one bracket, which may cite several places; `null` when it is not a citation. */
function citations(inside: string, kind: LessonChatSourceKind | null): ChatInline[] | null {
    const parts = inside.split(/[,;]/).map((part) => part.trim());
    if (kind === 'video') {
        const found = parts.map((part) => TIME_PART.exec(part));
        return found.every(Boolean)
            ? found.map((match, i) => ({ type: 'time', seconds: secondsOf(match![1]), label: parts[i] }))
            : null;
    }
    if (kind === 'pdf' && /^(p{1,2}\.|pages?|trang)\s*\d/i.test(parts[0])) {
        const found = parts.map((part) => PAGE_PART.exec(part));
        return found.every(Boolean)
            ? found.map((match, i) => ({ type: 'page', page: Number(match![1]), label: parts[i].replace(/^\D+/, '') }))
            : null;
    }
    return null;
}

export function parseInline(text: string, kind: LessonChatSourceKind | null): ChatInline[] {
    const out: ChatInline[] = [];
    const push = (node: ChatInline) => {
        const last = out[out.length - 1];
        if (node.type === 'text' && last?.type === 'text') last.text += node.text;
        else out.push(node);
    };

    text.split(INLINE).forEach((piece, i) => {
        if (!piece) return;
        // split() with one group puts the matches at the odd places
        if (i % 2 === 0) return push({ type: 'text', text: piece });
        if (piece.startsWith('**')) return push({ type: 'bold', children: parseInline(piece.slice(2, -2), kind) });
        if (piece.startsWith('`')) return push({ type: 'code', text: piece.slice(1, -1) });
        if (piece.startsWith('*')) return push({ type: 'italic', children: parseInline(piece.slice(1, -1), kind) });

        const cited = citations(piece.slice(1, -1), kind);
        if (cited) cited.forEach(push);
        else push({ type: 'text', text: piece });
    });

    return out;
}

export function parseChatMarkdown(markdown: string, kind: LessonChatSourceKind | null): ChatBlock[] {
    const blocks: ChatBlock[] = [];
    let open: ChatBlock | null = null;
    let code: string[] | null = null;
    // `[general]` marks the block it starts, and a list written straight under it
    let general = false;

    const close = () => {
        open = null;
    };

    for (const raw of markdown.replace(/\r\n/g, '\n').split('\n')) {
        if (code) {
            if (/^\s*```/.test(raw)) {
                blocks.push({ type: 'code', text: code.join('\n') });
                code = null;
            } else code.push(raw);
            continue;
        }
        if (/^\s*```/.test(raw)) {
            close();
            general = false;
            code = [];
            continue;
        }

        const line = raw.trim();
        if (!line) {
            // a blank line ends a paragraph; a list may go on after it
            if (open?.type === 'paragraph') close();
            general = false;
            continue;
        }

        const item = /^(?:([-*•])|(\d{1,3})[.)])\s+(.*)$/.exec(line);
        const marked = item ? item[3] : line.replace(/^#{1,6}\s+/, '');
        const isMarked = GENERAL.test(marked);
        const content = marked.replace(GENERAL, '');

        if (item) {
            const ordered = item[2] !== undefined;
            if (isMarked) general = true;
            if (open?.type !== 'list' || open.ordered !== ordered || (general && !open.general)) {
                open = { type: 'list', general, ordered, start: ordered ? Number(item[2]) : 1, items: [] };
                blocks.push(open);
            }
            open.items.push(parseInline(content, kind));
            continue;
        }

        const heading = /^#{1,6}\s+/.test(line);
        if (isMarked) {
            general = true;
            close();
        }
        if (!content) continue; // the mark on a line of its own

        const parsed = parseInline(content, kind);
        if (heading) {
            blocks.push({ type: 'paragraph', general, lines: [[{ type: 'bold', children: parsed }]] });
            close();
        } else if (open?.type === 'paragraph') {
            open.lines.push(parsed);
        } else {
            open = { type: 'paragraph', general, lines: [parsed] };
            blocks.push(open);
        }
    }

    // a reply still being written, or cut off inside a code block
    if (code) blocks.push({ type: 'code', text: code.join('\n') });

    return blocks;
}
