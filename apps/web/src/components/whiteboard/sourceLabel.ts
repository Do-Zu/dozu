import type { BoardPartView } from './types';

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** `p. 4`, `page 4`, `trang 4` or `4`: a PDF page, however the AI wrote it. A time has a colon and never matches. */
const PAGE = /^(?:p{1,2}\.?|pages?|trang)?\s*(\d{1,5})$/i;

/**
 * Where a part comes from, in words: "Lesson 12:24", "Lesson p. 4" (the page written as the reply writes it, in the
 * language of the screen), or "Added by AI". Empty for a lesson part with no place.
 */
export function sourceLabel(part: Pick<BoardPartView, 'source' | 'at'>, t: Translate): string {
    if (part.source !== 'lesson') return t('source.added');
    const at = part.at.trim();
    if (!at) return '';
    const page = PAGE.exec(at);
    return page ? t('source.lessonPage', { page: Number(page[1]) }) : t('source.lesson', { at });
}
