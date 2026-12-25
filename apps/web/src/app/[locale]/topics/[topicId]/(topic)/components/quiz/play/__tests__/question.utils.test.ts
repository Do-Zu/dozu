import { describe, expect, it } from 'vitest';
import { correctText, matchesBlank, questionKind, visibleChoices } from '../question.utils';

describe('the kind of a question', () => {
    it.each(['Free Response', 'free', 'open-ended', ' Open_Ended '])('reads %j as free response', (type) => {
        expect(questionKind(type)).toBe('free');
    });

    it.each(['Fill in the blank', 'fill-in-the-blank', 'fill_blank', ' BLANK '])('reads %j as a blank', (type) => {
        expect(questionKind(type)).toBe('blank');
    });

    it.each(['Multiple Choice', 'True or False', '', null, undefined])('reads %j as a choice', (type) => {
        expect(questionKind(type)).toBe('choice');
    });
});

describe('the choices to show', () => {
    it('skips blank choices and keeps the original index of the others', () => {
        expect(visibleChoices(['Paris', '  ', 'Rome', '', 'Oslo'])).toEqual([
            { index: 0, text: 'Paris' },
            { index: 2, text: 'Rome' },
            { index: 4, text: 'Oslo' },
        ]);
    });

    it('is empty without choices', () => {
        expect(visibleChoices(null)).toEqual([]);
    });
});

describe('the correct text', () => {
    it('is the choice at the correct index', () => {
        expect(correctText({ choices: ['', 'Rome'], correctIndex: 1 })).toBe('Rome');
    });

    it('is empty when there is none', () => {
        expect(correctText({ choices: null, correctIndex: null })).toBe('');
        expect(correctText({ choices: ['a'], correctIndex: 3 })).toBe('');
    });
});

describe('an exact answer to a blank', () => {
    it('ignores case and extra spaces', () => {
        expect(matchesBlank('  the   Cell ', 'The cell')).toBe(true);
    });

    it('matches Vietnamese typed as separate letters and marks', () => {
        expect(matchesBlank('te\u0302\u0301 ba\u0300o', 't\u1ebf b\u00e0o')).toBe(true);
    });

    it('counts accents', () => {
        expect(matchesBlank('te bao', 't\u1ebf b\u00e0o')).toBe(false);
    });

    it('never matches an empty answer', () => {
        expect(matchesBlank('  ', '')).toBe(false);
    });
});
