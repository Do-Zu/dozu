/* eslint-disable no-undef */
import { generatePromptText } from '../prompt';

/** The text the prompt puts between the delimiters of one block. */
const block = (prompt: string, name: string) =>
    prompt.match(new RegExp(`\\n<<__${name}__>>\\n([\\s\\S]*?)\\n<<__END_${name}__>>`))?.[1];

const review = (feynmanReviewOptions?: unknown) =>
    generatePromptText('idk', 'FEYNMAN_REVIEW', { feynmanReviewOptions } as never);

describe('the Feynman review prompt', () => {
    it('gives the learner only their explanation; the questions and the lesson have their own blocks', () => {
        const prompt = review({
            questions: ['Where does the oxygen come from?', 'Where does it happen?'],
            lessonText: 'front: Where does the oxygen come from?\nback: From water.',
        });

        expect(block(prompt, 'LEARNER')).toBe('idk');
        expect(block(prompt, 'QUESTIONS')).toBe('Where does the oxygen come from?\nWhere does it happen?');
        expect(block(prompt, 'REF')).toBe('front: Where does the oxygen come from?\nback: From water.');
    });

    it('carries the whole lesson, however long it is', () => {
        const lessonText = `${'A card about the cell. '.repeat(600)}The last card.`;

        const prompt = review({ questions: [], lessonText });

        expect(block(prompt, 'REF')).toBe(lessonText);
    });

    it('still builds a prompt when the request has no questions or lesson, or they are not text', () => {
        for (const options of [undefined, {}, { questions: 'why?', lessonText: 42 }]) {
            const prompt = review(options);

            expect(block(prompt, 'LEARNER')).toBe('idk');
            expect(block(prompt, 'QUESTIONS')).toBe('');
            expect(block(prompt, 'REF')).toBe('');
        }
    });
});
