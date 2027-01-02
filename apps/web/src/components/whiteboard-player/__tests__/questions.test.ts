import { describe, expect, it } from 'vitest';
import { isStepQuestion, MIN_PARTS, partsAtEnd, playable, playableQuestions, QUESTIONS_KEY, readQuestionsOn, writeQuestionsOn, type StepQuestion } from '../questions';
import type { Session } from '../types';

const place = (id: string, name: string) => ({ type: 'place' as const, id, shape: 'box', icon: '', name });
const sentence = (say: string, moves: Session['steps'][number]['sentences'][number]['moves'] = []) => ({ say, source: 'added' as const, at: '', moves });

const session: Session = {
    title: 'Tea',
    steps: [
        { name: 'One', sentences: [sentence('Tea cools.', [{ type: 'write', id: 'note', text: 'heat leaves', as: 'words' }]), sentence('A wide cup.', [place('wide', 'wide cup')]), sentence('A narrow cup.', [place('narrow', 'narrow cup')])] },
        { name: 'Two', sentences: [sentence('Put one aside.', [{ type: 'keep', stay: ['wide', 'note'], go: ['narrow'] }])] },
    ],
};
const ask: StepQuestion = { ask: 'Which cup?', answer: 'wide', why: 'It is wide.', help: { step: 1, sentence: 1 } };

describe('the parts that can be tapped', () => {
    it('are the things placed and the texts written, less what a keep sent away', () => {
        expect(partsAtEnd(session, 0)).toEqual([{ id: 'note', name: 'heat leaves' }, { id: 'wide', name: 'wide cup' }, { id: 'narrow', name: 'narrow cup' }]);
        expect(partsAtEnd(session, 1).map((part) => part.id)).toEqual(['note', 'wide']);
    });
});

describe('a question the player may ask', () => {
    it('is given with its parts when it is fair', () => {
        expect(playable(session, 0, ask)).toEqual({ ...ask, parts: partsAtEnd(session, 0) });
        expect(MIN_PARTS).toBe(3);
    });

    it('is not asked with fewer than three parts, an answer that is not a part, or help that was not told', () => {
        expect(playable(session, 1, { ...ask, answer: 'wide' })).toBeUndefined();
        expect(playable(session, 0, { ...ask, answer: 'narrow2' })).toBeUndefined();
        expect(playable(session, 0, { ...ask, help: { step: 2, sentence: 1 } })).toBeUndefined();
        expect(playable(session, 0, { ...ask, help: { step: 1, sentence: 9 } })).toBeUndefined();
        expect(playable(session, 0, { ...ask, help: { step: 0, sentence: 1 } })).toBeUndefined();
    });

    it('is not trusted further than its shape', () => {
        expect(isStepQuestion(ask)).toBe(true);
        for (const bad of [null, {}, { ...ask, ask: ' ' }, { ...ask, why: 3 }, { ...ask, help: { step: 1 } }, { ...ask, help: { step: 1.5, sentence: 1 } }]) expect(isStepQuestion(bad)).toBe(false);
        expect(playable(session, 0, { ...ask, ask: '' })).toBeUndefined();
    });

    it('is asked for the steps that have one, by step', () => {
        expect(playableQuestions(session, [ask, ask]).map((question) => !!question)).toEqual([true, false]);
        expect(playableQuestions(session, undefined)).toEqual([undefined, undefined]);
    });
});

describe('the memory of "questions off"', () => {
    const memory = () => {
        const kept = new Map<string, string>();
        return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key), kept };
    };

    it('is on until the learner turns it off, and is remembered', () => {
        const storage = memory();
        expect(readQuestionsOn(storage)).toBe(true);
        writeQuestionsOn(storage, false);
        expect(storage.kept.get(QUESTIONS_KEY)).toBe('1');
        expect(readQuestionsOn(storage)).toBe(false);
        writeQuestionsOn(storage, true);
        expect(readQuestionsOn(storage)).toBe(true);
    });

    it('is on where there is no storage, or it throws', () => {
        expect(readQuestionsOn(undefined)).toBe(true);
        const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } };
        expect(readQuestionsOn(blocked)).toBe(true);
        expect(() => writeQuestionsOn(blocked, false)).not.toThrow();
    });
});
