import { promptTypeFor } from '@/utils/prompt';

describe('promptTypeFor', () => {
    it.each([
        ['flashcard', 'FLASH_CARD'],
        ['quiz', 'QUIZ'],
        ['mindmap', 'MIND_MAP'],
        ['feynman_review', 'FEYNMAN_REVIEW'],
        ['feynman_question', 'FEYNMAN_QUESTION'],
        ['short_summary', 'SHORT_SUMMARY'],
        ['multi_node_flashcard', 'MULTI_NODE_FLASHCARD'],
    ])('maps the request type %s to %s', (requestType, expected) => {
        expect(promptTypeFor(requestType)).toBe(expected);
    });

    it('ignores the case of the request type', () => {
        expect(promptTypeFor('FlashCard')).toBe('FLASH_CARD');
        expect(promptTypeFor('QUIZ')).toBe('QUIZ');
    });

    it.each([['unknown'], [''], [undefined], [null], [42]])('has no type for %p', requestType => {
        expect(promptTypeFor(requestType)).toBeUndefined();
    });
});
