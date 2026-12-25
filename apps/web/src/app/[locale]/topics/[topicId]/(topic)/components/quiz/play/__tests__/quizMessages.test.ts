import { describe, expect, it } from 'vitest';

import enQuiz from '../../../../../../../../../../messages/en/quiz.json';
import enTopic from '../../../../../../../../../../messages/en/topic.json';
import viQuiz from '../../../../../../../../../../messages/vi/quiz.json';
import viTopic from '../../../../../../../../../../messages/vi/topic.json';

const keys = (value: unknown, path = ''): string[] =>
    typeof value === 'object' && value !== null
        ? Object.entries(value).flatMap(([key, child]) => keys(child, path ? `${path}.${key}` : key))
        : [path];

const texts = (value: unknown): string[] =>
    typeof value === 'object' && value !== null ? Object.values(value).flatMap(texts) : [String(value)];

describe('the quiz messages', () => {
    it.each([
        ['quiz.json', enQuiz, viQuiz],
        ['topic.json', enTopic, viTopic],
    ])('have the same keys in both languages in %s', (_, en, vi) => {
        expect(keys(vi).sort()).toEqual(keys(en).sort());
    });

    it('of the lesson quiz use no em dash', () => {
        for (const text of [...texts(enQuiz.quiz.play), ...texts(viQuiz.quiz.play)]) {
            expect(text).not.toContain('—');
        }
    });
});
