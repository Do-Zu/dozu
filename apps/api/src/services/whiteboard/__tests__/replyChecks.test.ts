/* eslint-disable no-undef */
import type { LessonUnit } from '@/services/chat/lessonSource';
import {
    LEARNER_ANSWER_MAX,
    checkAnswerCheck,
    newIdeaWords,
    checkExplanation,
    checkObjection,
    countSentences,
    countWords,
    prepareLearnerAnswer,
    replyProblems,
    stripMarks,
} from '../replyChecks';

describe('the limits of a reply: two sentences, 35 words', () => {
    it('counts sentences by their end, not by every dot', () => {
        expect(countSentences('One sentence.')).toBe(1);
        expect(countSentences('It is 3.5 percent. Why?')).toBe(2);
        expect(countSentences('It has no full stop')).toBe(1);
        expect(countSentences('Wait... what? Really!')).toBe(3);
        expect(countSentences('Use a hash map, e.g. a dictionary. It is fast.')).toBe(2);
        expect(countSentences('Máy chủ gốc chỉ chỉ đường. Máy chủ có thẩm quyền mới trả về IP.')).toBe(2);
        expect(countSentences('')).toBe(0);
    });

    it('counts the words, in English and Vietnamese, and not lone dashes', () => {
        expect(countWords('The driver sends the tasks.')).toBe(5);
        expect(countWords('Ngô Quyền đóng cọc – rồi nhử địch')).toBe(7);
        expect(countWords('  ')).toBe(0);
    });

    it.each([
        ['English', 'The Driver sends the tasks. What had the Cluster Manager already done by then?'],
        ['Vietnamese', 'Bạn đã có ý chính. Máy chủ gốc làm gì trong chuỗi này?'],
    ])('accepts two sentences in %s', (_language, reply) => {
        expect(replyProblems(reply)).toEqual([]);
    });

    it('accepts exactly 35 words and refuses 36', () => {
        const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ') + '.';

        expect(replyProblems(words(35))).toEqual([]);
        expect(replyProblems(words(36)).join(' ')).toMatch(/36 words/);
    });

    it('refuses a third sentence and an empty reply', () => {
        expect(replyProblems('One. Two. Three.').join(' ')).toMatch(/3 sentences/);
        expect(replyProblems('   ').join(' ')).toMatch(/empty/);
    });
});

describe('marks in a reply', () => {
    it('are not text: places, pages, parts and general knowledge are taken out', () => {
        expect(stripMarks('Look at [12:24] and [p. 4]. [#slot] [general] Water boils lower.')).toBe('Look at and . Water boils lower.');
        expect(stripMarks('Nothing to take out [not a mark].')).toBe('Nothing to take out [not a mark].');
    });

    it('do not count as words or sentences, "p." included', () => {
        expect(replyProblems('The key goes to the server [p. 4]. What does the server do with it? [#slot]')).toEqual([]);
        const words = Array.from({ length: 35 }, (_, i) => `word${i}`).join(' ');
        expect(replyProblems(`${words} [12:24] [#slot] [general]`)).toEqual([]);
    });
});

describe('the words a learner types', () => {
    it('are tidied and cut at the limit, never more than about 200 characters', () => {
        expect(prepareLearnerAnswer('  the   key \n goes   to the server  ')).toBe('the key goes to the server');
        expect(prepareLearnerAnswer('x'.repeat(500))).toHaveLength(LEARNER_ANSWER_MAX);
        expect(LEARNER_ANSWER_MAX).toBe(200);
        expect(prepareLearnerAnswer('')).toBe('');
    });

    it('are not cut in the middle of a letter with an accent', () => {
        const cut = prepareLearnerAnswer('ế'.repeat(300));

        expect([...cut]).toHaveLength(LEARNER_ANSWER_MAX);
    });
});

describe('checking an answer check', () => {
    const context = { answerTitle: 'Khi nước triều rút', learnerText: 'khi nuoc len' };
    const check = (verdict: 'right' | 'partly' | 'not_yet', reply: string) => ({ verdict, reply });

    it('accepts a reply within the limits that does not state the answer', () => {
        expect(checkAnswerCheck(check('not_yet', 'Xem lại [06:31]: thuyền địch bị nhử vào lúc nào so với cọc?'), context)).toEqual([]);
        expect(checkAnswerCheck(check('partly', 'Đúng là phải chờ nước. Lúc nước đang lên hay xuống thì cọc nổi lên?'), context)).toEqual([]);
    });

    it('lets a right verdict say the answer, because the learner has it', () => {
        expect(checkAnswerCheck(check('right', 'Đúng, ông đánh khi nước triều rút.'), { ...context, learnerText: 'triều rút' })).toEqual([]);
    });

    it('refuses a not_yet reply that states the answer, whatever the case and punctuation', () => {
        const problems = checkAnswerCheck(check('not_yet', 'Chưa: ông đánh KHI NƯỚC TRIỀU RÚT!'), context);

        expect(problems.join(' ')).toMatch(/states the answer/);
    });

    it('refuses a partly reply that states the answer too, in English and in Vietnamese', () => {
        const english = { answerTitle: 'Launches executors', learnerText: 'the manager hands out work' };

        expect(checkAnswerCheck(check('partly', 'Next the manager launches executors [12:24].'), english).join(' ')).toMatch(/states the answer/);
        expect(checkAnswerCheck(check('partly', 'Gần đúng: ông đánh khi nước triều rút.'), context).join(' ')).toMatch(/states the answer/);
    });

    it('does not count a partly reply that only repeats what the learner wrote', () => {
        const learner = { answerTitle: 'launches executors', learnerText: 'it launches executors somewhere' };

        expect(checkAnswerCheck(check('partly', 'You wrote that it launches executors; on which part?'), learner)).toEqual([]);
    });

    it('does not count a not_yet reply that only repeats what the learner wrote', () => {
        const learner = { answerTitle: 'launches executors', learnerText: 'it launches executors maybe?' };

        expect(checkAnswerCheck(check('not_yet', 'You wrote that it launches executors; which part does that line speak of?'), learner)).toEqual([]);
    });

    it('wants nothing typed to be not_yet', () => {
        expect(checkAnswerCheck(check('right', 'Good.'), { ...context, learnerText: '   ' }).join(' ')).toMatch(/nothing/);
        expect(checkAnswerCheck(check('partly', 'Good.'), { ...context, learnerText: '' }).join(' ')).toMatch(/nothing/);
        expect(checkAnswerCheck(check('not_yet', 'Look at [06:31].'), { ...context, learnerText: '' })).toEqual([]);
    });

    it('holds the reply to its limits', () => {
        expect(checkAnswerCheck(check('partly', 'One. Two. Three.'), context).join(' ')).toMatch(/sentences/);
        expect(checkAnswerCheck(check('not_yet', ''), context).join(' ')).toMatch(/empty/);
    });
});

describe('the idea of the box in a reply that is not right', () => {
    const idea = ['The same number of molecules take up more space, because the fixed pattern is more open than liquid water. The molecules do not get lighter: the mass is the same.'];
    const visible = 'When water freezes and its molecules lock into the new pattern, what changes to make the same molecules less dense? Hydrogen bonds hexagon pattern';
    const context = { answerTitle: 'Takes more space', learnerText: 'The molecules get spaced out in the hexagon pattern so ice takes up more room. Also the bonds make them lighter.', answerIdea: idea, visibleText: visible };
    const check = (reply: string, verdict: 'partly' | 'not_yet' = 'partly') => ({ verdict, reply });

    it('finds the words of the idea that neither the learner nor the board used', () => {
        expect(newIdeaWords('The mass is the same, but the pattern is more open than water.', idea, [context.learnerText, visible])).toEqual(expect.arrayContaining(['mass', 'open']));
        expect(newIdeaWords('Look at the Hydrogen bonds part.', idea, [context.learnerText, visible])).toEqual([]);
    });

    it('matches words by their first letters, so "spaced" in the answer covers "space" in the idea', () => {
        expect(newIdeaWords('You said spaced out.', idea, [context.learnerText, visible])).toEqual([]);
    });

    it('refuses a reply that brings two or more words of the idea the learner did not have', () => {
        const problems = checkAnswerCheck(check('Look at "lighter": is the mass the same once the pattern is more open?'), context);

        expect(problems.join(' ')).toMatch(/missing idea/);
    });

    it('lets one shared word through, because a good pointer may use a common word', () => {
        expect(checkAnswerCheck(check('Look at "lighter": what happens to the mass when the pattern forms [#bond]?'), context)).toEqual([]);
    });

    it('leaves Vietnamese replies to the readers, whose words are too short to compare', () => {
        const vi = { answerTitle: 'Đếm số phần nửa', learnerText: 'chia thì nhỏ đi', answerIdea: ['Phép chia đang hỏi có bao nhiêu phần một phần hai nằm trong 6.'], visibleText: '' };

        expect(checkAnswerCheck({ verdict: 'partly', reply: 'Bạn xem lại phép chia: trong 6 có bao nhiêu phần hai?' }, vi)).toEqual([]);
    });

    it('does not judge a right reply or a check run without the idea', () => {
        expect(checkAnswerCheck({ verdict: 'right', reply: 'Yes: the mass is the same, the pattern is more open.' }, context)).toEqual([]);
        expect(checkAnswerCheck(check('The mass is the same and the pattern is more open.'), { answerTitle: 'x', learnerText: 'y' })).toEqual([]);
    });
});

describe('pointing at the line that holds the answer', () => {
    const context = { answerTitle: 'Assumes no effect', learnerText: 'the p is the chance it does nothing', slotAt: 'p. 88', tries: 1 };
    const check = (reply: string, verdict: 'partly' | 'not_yet' = 'not_yet') => ({ verdict, reply });

    it('is not done by a not_yet reply before two tries were not right', () => {
        expect(checkAnswerCheck(check('Reread the line that defines a p-value [p. 88].'), context).join(' ')).toMatch(/holds the answer/);
        expect(checkAnswerCheck(check('Reread the line that defines a p-value [p.88].'), context).join(' ')).toMatch(/holds the answer/);
    });

    it('is allowed from the third try on, and for a place that is not the line', () => {
        expect(checkAnswerCheck(check('Reread the line that defines a p-value [p. 88].'), { ...context, tries: 2 })).toEqual([]);
        expect(checkAnswerCheck(check('Reread the line about sample size [p. 90].'), context)).toEqual([]);
    });

    it('is not held against a partly reply, which names what is right with its line', () => {
        expect(checkAnswerCheck(check('That it is about chance is right [p. 88]. What did you mean by "nothing"?', 'partly'), context)).toEqual([]);
    });
});

describe('checking an objection', () => {
    const units: LessonUnit[] = [
        { start: 744, text: 'The driver talks to the cluster manager and asks for resources.' },
        { start: 758, text: 'The cluster manager launches executors on the worker nodes.' },
    ];
    const supported = {
        verdict: 'supported' as const,
        reply: 'The lesson says the cluster manager launches them.',
        quote: 'The cluster manager launches executors',
        at: '12:38',
        correction: '',
    };

    it('accepts a supported objection whose quote is at its place', () => {
        expect(checkObjection(supported, units)).toEqual([]);
    });

    it('wants a quote from the lesson when the lesson supports the board', () => {
        expect(checkObjection({ ...supported, quote: '' }, units).join(' ')).toMatch(/quote/);
        expect(checkObjection({ ...supported, quote: 'the manager never launches anything' }, units).join(' ')).toMatch(/not in the lesson/);
        expect(checkObjection({ ...supported, quote: 'asks for resources', at: '12:38' }, units).join(' ')).toMatch(/not at/);
    });

    it.each(['too_simple', 'wrong'] as const)('wants the correction when the verdict is %s', verdict => {
        const objection = { ...supported, verdict, quote: '', at: '', correction: '' };

        expect(checkObjection(objection, units).join(' ')).toMatch(/correction/);
        expect(checkObjection({ ...objection, correction: 'In standalone mode the workers start them.' }, units)).toEqual([]);
    });

    it('holds the reply to its limits', () => {
        expect(checkObjection({ ...supported, reply: 'One. Two. Three.' }, units).join(' ')).toMatch(/sentences/);
    });

    it('works on Vietnamese text', () => {
        const vi: LessonUnit[] = [{ start: 404, text: 'đến khi nước triều rút thì quân ta mới quay lại đánh mạnh' }];
        const objection = {
            verdict: 'supported' as const,
            reply: 'Bài giảng nói quân ta đánh khi nước triều rút.',
            quote: 'Quân ta mới quay lại đánh mạnh',
            at: '06:44',
            correction: '',
        };

        expect(checkObjection(objection, vi)).toEqual([]);
    });
});

describe('checking an explanation check', () => {
    const check = (statuses: string[], outcome: string, reply = 'You have the Driver. What had the Cluster Manager already done?') => ({
        points: statuses.map((status, i) => ({ point: i + 1, status })),
        outcome,
        reply,
    });

    it('accepts a result that agrees with itself', () => {
        expect(checkExplanation(check(['present', 'present'], 'complete') as never, 2)).toEqual([]);
        expect(checkExplanation(check(['present', 'missing'], 'one_gap') as never, 2)).toEqual([]);
        expect(checkExplanation(check(['present', 'wrong'], 'wrong') as never, 2)).toEqual([]);
        expect(checkExplanation(check(['missing', 'missing'], 'too_vague') as never, 2)).toEqual([]);
        expect(checkExplanation(check(['missing', 'missing'], 'shown') as never, 2)).toEqual([]);
    });

    it('wants every key point judged once', () => {
        expect(checkExplanation(check(['present'], 'complete') as never, 2).join(' ')).toMatch(/every key point/);
        expect(checkExplanation(check(['present', 'present', 'present'], 'complete') as never, 2).join(' ')).toMatch(/every key point/);
    });

    it('refuses an outcome the points do not support', () => {
        expect(checkExplanation(check(['present', 'missing'], 'complete') as never, 2).join(' ')).toMatch(/complete/);
        expect(checkExplanation(check(['present', 'present'], 'one_gap') as never, 2).join(' ')).toMatch(/one_gap/);
        expect(checkExplanation(check(['missing', 'missing'], 'one_gap') as never, 2).join(' ')).toMatch(/one_gap/);
        expect(checkExplanation(check(['present', 'missing'], 'wrong') as never, 2).join(' ')).toMatch(/wrong/);
        expect(checkExplanation(check(['present', 'present'], 'too_vague') as never, 2).join(' ')).toMatch(/too_vague/);
    });

    it('holds the reply to its limits', () => {
        expect(checkExplanation(check(['present', 'present'], 'complete', 'One. Two. Three.') as never, 2).join(' ')).toMatch(/sentences/);
    });
});
