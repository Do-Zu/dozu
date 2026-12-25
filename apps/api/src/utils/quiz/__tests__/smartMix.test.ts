import { pickSmartMix, type ISmartMixGroups } from '@/utils/quiz/smartMix';

const questions = (...ids: number[]) => ids.map(questionId => ({ questionId }));

const groups = (ids: {
    due?: number[];
    wrong?: number[];
    weak?: number[];
    new?: number[];
}): ISmartMixGroups<{ questionId: number }> => ({
    due: questions(...(ids.due ?? [])),
    wrong: questions(...(ids.wrong ?? [])),
    weak: questions(...(ids.weak ?? [])),
    new: questions(...(ids.new ?? [])),
});

const chosen = (picked: { questionId: number }[]) => picked.map(q => q.questionId).sort((a, b) => a - b);

/** A repeatable random source, so a test that depends on the draw can say which draw. */
const seeded = (seed: number) => () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
};

describe('Smart mix', () => {
    const all = groups({ due: [1, 2], wrong: [3, 4], weak: [5, 6], new: [7, 8] });

    it.each([
        [2, [1, 2]],
        [4, [1, 2, 3, 4]],
        [6, [1, 2, 3, 4, 5, 6]],
        [8, [1, 2, 3, 4, 5, 6, 7, 8]],
    ])('fills %i questions from due, then wrong, then weak, then new', (length, expected) => {
        expect(chosen(pickSmartMix(all, length, seeded(1)))).toEqual(expected);
    });

    it('takes each question once, however many groups it is in, and fills the freed places from later groups', () => {
        const overlapping = groups({ due: [1, 2], wrong: [1, 2], weak: [2, 3], new: [4] });

        expect(chosen(pickSmartMix(overlapping, 4, seeded(1)))).toEqual([1, 2, 3, 4]);
    });

    it('uses what there is when fewer questions are available than the length', () => {
        expect(chosen(pickSmartMix(groups({ wrong: [3], new: [7] }), 10))).toEqual([3, 7]);
    });

    it('is empty when nothing is left', () => {
        expect(pickSmartMix(groups({}), 10)).toEqual([]);
    });

    it('takes everything for the length "all"', () => {
        expect(chosen(pickSmartMix(all, 'all'))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    });

    it('draws at random inside a group', () => {
        const due = groups({ due: [1, 2, 3, 4, 5, 6] });
        const draws = new Set(Array.from({ length: 20 }, (_, i) => chosen(pickSmartMix(due, 2, seeded(i + 1))).join()));

        expect(draws.size).toBeGreaterThan(1);
    });

    it('shuffles the chosen questions, so the groups are not served one after another', () => {
        const orders = new Set(
            Array.from({ length: 20 }, (_, i) =>
                pickSmartMix(groups({ due: [1], wrong: [2], weak: [3], new: [4] }), 4, seeded(i + 1))
                    .map(q => q.questionId)
                    .join()
            )
        );

        expect(orders.size).toBeGreaterThan(1);
    });
});
