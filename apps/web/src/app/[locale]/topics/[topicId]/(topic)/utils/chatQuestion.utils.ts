import type { BoardRequest } from './lessonBoard.store';

/** The longest message the lesson chat takes (MAX_QUESTION_LENGTH in the Local Service's lessonChat.service.ts). */
const MESSAGE_MAX_LENGTH = 4000;

type Translate = (key: 'question' | 'questionWith' | 'questionSelected', values: Record<string, string>) => string;

/** The question the lesson chat is asked in place of a board: the PDF selection and what confuses the learner. */
export function chatQuestionOf(
    { passage, label, confusion }: Pick<BoardRequest, 'passage' | 'label' | 'confusion'>,
    t: Translate,
): string {
    const said = confusion.trim();
    const selected =
        passage.kind === 'pdf'
            ? [passage.text, ...(passage.continued ?? []).map((piece) => piece.text)].filter(Boolean).join(' ')
            : '';
    if (!selected) return said ? t('questionWith', { label, confusion: said }) : t('question', { label });

    const after = said ? `\n${said}` : '';
    const room = MESSAGE_MAX_LENGTH - t('questionSelected', { label, text: '' }).length - after.length;
    // a long selection is cut to fit, never through the middle of a two-part character
    const text = selected.slice(0, room).replace(/[\uD800-\uDBFF]$/, '');
    return t('questionSelected', { label, text }) + after;
}
