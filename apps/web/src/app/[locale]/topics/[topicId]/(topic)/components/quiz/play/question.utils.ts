import { IQuizQuestion } from './quizPlay.types';

export type QuestionKind = 'choice' | 'blank' | 'free';

const FREE_TYPES = ['free response', 'free', 'open-ended', 'open_ended'];
const BLANK_TYPES = ['fill in the blank', 'fill-in-the-blank', 'fill_blank', 'blank'];

export function questionKind(questionType: string | null | undefined): QuestionKind {
    const type = (questionType ?? '').toLowerCase().trim();
    if (FREE_TYPES.includes(type)) return 'free';
    return BLANK_TYPES.includes(type) ? 'blank' : 'choice';
}

export interface IShownChoice {
    /** Position in the question's own `choices`, which is what `correctIndex` and saved answers count by. */
    index: number;
    text: string;
}

export function visibleChoices(choices: IQuizQuestion['choices'] | undefined): IShownChoice[] {
    return (choices ?? []).map((text, index) => ({ index, text })).filter(({ text }) => !!text?.trim());
}

export function correctText({ choices, correctIndex }: Pick<IQuizQuestion, 'choices' | 'correctIndex'>): string {
    return (correctIndex === null ? undefined : choices?.[correctIndex]) ?? '';
}

// NFC, so the same Vietnamese letter typed as one character or as letter plus marks compares equal.
const comparable = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase().normalize('NFC');

export function matchesBlank(answer: string, expected: string): boolean {
    return comparable(answer) !== '' && comparable(answer) === comparable(expected);
}
