import { generatePromptText } from '../prompt';

describe('the Feynman question prompt', () => {
    it('carries every card, however long the content is', () => {
        const cards = Array.from(
            { length: 60 },
            (_, i) => `Card ${i + 1}: What does part ${i + 1} of the cell do, and why does it matter to the whole cell?`
        );
        const content = cards.join('\n');
        expect(content.length).toBeGreaterThan(5000);

        const prompt = generatePromptText(content, 'FEYNMAN_QUESTION');

        expect(cards.filter(card => !prompt.includes(card))).toEqual([]);
        expect(prompt).not.toContain('truncated');
    });
});
