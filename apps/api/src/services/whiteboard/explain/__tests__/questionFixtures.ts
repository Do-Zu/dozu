import type { Move } from '../format';
import type { ToldStep } from '../questionParts';

/**
 * A small made-up lesson on why hot tea cools, told in two steps, as the Local Service hands its steps over (things named by
 * their labels). Nothing here says how well a real AI writes a question: it is what the tests of the questions share.
 */

const place = (id: string, name: string): Move => ({ type: 'place', id, shape: 'box', icon: '', name });
const write = (id: string, text: string): Move => ({ type: 'write', id, text, as: 'words' });

export const TEA_EN: ToldStep[] = [
    {
        name: 'Where the heat goes',
        sentences: [
            { say: 'Hot tea loses its heat through its open surface.', moves: [write('note', 'heat leaves through the surface')] },
            { say: 'A wide cup has a big open surface.', moves: [place('wide', 'wide cup')] },
            { say: 'A narrow cup has a small open surface.', moves: [place('narrow', 'narrow cup')] },
            { say: 'A cup with a lid has no open surface.', moves: [place('lid', 'cup with a lid')] },
        ],
    },
    {
        name: 'Taking a cup away',
        sentences: [
            { say: 'Now the lid cup is put aside.', moves: [{ type: 'keep', stay: ['wide', 'narrow', 'note'], go: ['lid'] }] },
            { say: 'Only two cups are left to compare.', moves: [] },
        ],
    },
];

export const TEA_VI: ToldStep[] = [
    {
        name: 'Nhiệt đi đâu',
        sentences: [
            { say: 'Trà nóng mất nhiệt qua phần mặt thoáng ở miệng cốc.', moves: [write('note', 'nhiệt thoát ra qua mặt thoáng')] },
            { say: 'Cốc rộng miệng có mặt thoáng lớn.', moves: [place('rong', 'cốc rộng miệng')] },
            { say: 'Cốc hẹp miệng có mặt thoáng nhỏ.', moves: [place('hep', 'cốc hẹp miệng')] },
            { say: 'Cốc có nắp thì hầu như không còn mặt thoáng.', moves: [place('nap', 'cốc có nắp')] },
        ],
    },
];

/** A question that passes every check on step 1 of `TEA_EN`. */
export const GOOD_EN = {
    ask: 'You want your tea to be only lukewarm in ten minutes. Which cup should you pour it into?',
    answer: 'wide',
    why: 'The wide cup has the biggest open surface, so the most heat leaves the tea there and it cools fastest.',
    help: { step: 1, sentence: 1 },
};

export const GOOD_VI = {
    ask: 'Bạn muốn trà nguội xuống chỉ còn ấm sau mười phút. Nên rót trà vào cốc nào?',
    answer: 'rong',
    why: 'Cốc rộng miệng có mặt thoáng lớn nhất, nên nhiệt thoát ra nhiều nhất và trà nguội nhanh nhất.',
    help: { step: 1, sentence: 1 },
};

/** The line of a reply for one step. */
export const lineOf = (step: number, question: object) => JSON.stringify({ type: 'question', step, ...question });
