import { fisherYatesShuffle } from '@/utils/quiz/shuffle';

/** The groups a Smart mix is filled from. The caller has already left out what must not be served again today. */
export interface ISmartMixGroups<T> {
    due: T[];
    wrong: T[];
    weak: T[];
    new: T[];
}

/** Fills from due, wrong, weak, then new, each question once and at random inside a group, then shuffles. */
export function pickSmartMix<T extends { questionId: number }>(
    groups: ISmartMixGroups<T>,
    length: number | 'all',
    random: () => number = Math.random
): T[] {
    const limit = length === 'all' ? Infinity : length;
    const chosen = new Map<number, T>();

    for (const group of [groups.due, groups.wrong, groups.weak, groups.new]) {
        for (const question of fisherYatesShuffle(group, random)) {
            if (chosen.size >= limit) break;
            chosen.set(question.questionId, question);
        }
    }

    return fisherYatesShuffle([...chosen.values()], random);
}
