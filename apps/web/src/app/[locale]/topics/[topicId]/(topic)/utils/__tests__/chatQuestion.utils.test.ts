import { describe, expect, it } from 'vitest';
import { chatQuestionOf } from '../chatQuestion.utils';

const t = (key: string, values: Record<string, string>) =>
    ({
        question: `At ${values.label}.`,
        questionWith: `At ${values.label}: ${values.confusion}`,
        questionSelected: `This part of ${values.label}: "${values.text}"`,
    })[key]!;

const ask = (passage: Parameters<typeof chatQuestionOf>[0]['passage'], confusion = '') =>
    chatQuestionOf({ passage, label: 'page 2', confusion }, t);

describe('the question the chat is asked in place of a board', () => {
    const long = 'word '.repeat(200).trim();

    it('has the whole PDF selection, on every page of it, and what confuses the learner', () => {
        const passage = { kind: 'pdf' as const, page: 2, text: long, continued: [{ page: 3, text: 'the last words' }] };

        expect(ask(passage, '  why both? ')).toBe(`This part of page 2: "${long} the last words"\nwhy both?`);
    });

    it('fits in one chat message of 4,000 characters, keeping what confuses the learner', () => {
        const question = ask({ kind: 'pdf', page: 2, text: '😀'.repeat(3000) }, 'why?');

        expect(question.length).toBeLessThanOrEqual(4000);
        expect(question.length).toBeGreaterThan(3990);
        expect(question.endsWith('😀"\nwhy?')).toBe(true);
    });

    it('asks about the place when nothing is selected', () => {
        expect(ask({ kind: 'video', start: 0, end: 20 })).toBe('At page 2.');
        expect(ask({ kind: 'pdf', page: 2 }, 'why both?')).toBe('At page 2: why both?');
    });
});
