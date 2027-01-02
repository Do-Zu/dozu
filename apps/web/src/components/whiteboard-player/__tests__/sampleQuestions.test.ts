import { describe, expect, it } from 'vitest';
import { makeTimeline } from '../engine';
import { partsAtEnd, playable, playableQuestions } from '../questions';
import { IMMUNE_SAMPLES } from '../samples/immune';

describe('the questions of the checked sample', () => {
    for (const lang of ['en', 'vi'] as const) {
        const sample = IMMUNE_SAMPLES[lang];

        it(`${lang}: are asked for steps 2, 3 and 4, and step 1 ends as it always did`, () => {
            expect(playableQuestions(sample.session, sample.questions).map((q) => !!q)).toEqual([false, true, true, true]);
            expect(makeTimeline(sample.session, false, playableQuestions(sample.session, sample.questions)).questions).toHaveLength(4);
        });

        it(`${lang}: each has one answer among at least three parts, and help that was told`, () => {
            sample.questions.forEach((question, index) => {
                if (!question) return;
                const asked = playable(sample.session, index, question);
                expect(asked, `step ${index + 1}`).toBeDefined();
                expect(partsAtEnd(sample.session, index).length).toBeGreaterThanOrEqual(3);
                expect(question.ask.split(/\s+/).length).toBeLessThanOrEqual(30);
            });
        });

        it(`${lang}: no question says the name of its answer`, () => {
            sample.questions.forEach((question, index) => {
                if (!question) return;
                const name = partsAtEnd(sample.session, index).find((part) => part.id === question.answer)!.name.toLowerCase();
                expect(question.ask.toLowerCase()).not.toContain(name);
            });
        });
    }
});
