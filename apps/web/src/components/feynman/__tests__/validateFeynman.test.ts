import { describe, expect, it } from 'vitest';
import { validateFeynmanQuestion, validateFeynmanReview } from '../validateFeynman';

/** A reply as the model may send it: any JSON, not the type the screen wants. */
const question = (reply: unknown) => validateFeynmanQuestion(reply as never);

describe('validateFeynmanQuestion', () => {
    it('keeps the questions, hints and detected gaps of a good reply', () => {
        const reply = {
            questions: [{ content: 'What is photosynthesis?' }],
            hints: ['Think of a solar panel'],
            detectedGaps: [{ word: 'chloroplast', suggestion: 'Say where it happens' }],
        };

        expect(question(reply)).toEqual({ ok: true, data: reply });
    });

    it('fills in hints and gaps that are missing, so the panel never reads undefined', () => {
        const result = question({ questions: [{ content: 'Why?' }] });

        expect(result).toEqual({ ok: true, data: { questions: [{ content: 'Why?' }], hints: [], detectedGaps: [] } });
    });

    it('accepts questions given as plain strings', () => {
        const result = question({ questions: ['Why?'], hints: [], detectedGaps: [] });

        expect(result).toMatchObject({ ok: true, data: { questions: [{ content: 'Why?' }] } });
    });

    it('drops blank questions and malformed gaps', () => {
        const result = question({
            questions: [{ content: '  ' }, { content: 'Real one' }, { nope: 1 }],
            hints: ['', 'A hint', 3],
            detectedGaps: [{ word: 'x' }, { word: 'y', suggestion: 'z' }],
        });

        expect(result).toEqual({
            ok: true,
            data: { questions: [{ content: 'Real one' }], hints: ['A hint'], detectedGaps: [{ word: 'y', suggestion: 'z' }] },
        });
    });

    it.each([[{}], [{ questions: [] }], [{ questions: [{ content: '' }] }], [[]], ['text'], [null]])(
        'rejects %j as an invalid reply',
        (reply) => {
            expect(question(reply).ok).toBe(false);
        },
    );
});

describe('validateFeynmanReview', () => {
    it('accepts a review with scores and feedback, unchanged', () => {
        const review = { scores: { overall: 80 }, feedback: { summary: 'ok' }, hints: [] };

        expect(validateFeynmanReview(review as never)).toEqual({ ok: true, data: review });
    });

    it.each([[{}], [{ scores: { overall: 1 } }], [{ feedback: {} }], [[]], [null]])(
        'rejects %j as not a review',
        (reply) => {
            expect(validateFeynmanReview(reply as never).ok).toBe(false);
        },
    );
});
