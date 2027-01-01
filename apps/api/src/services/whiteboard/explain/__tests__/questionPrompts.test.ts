import assert from 'node:assert/strict';
import { shareOfWordsIn } from '../checks';
import { checkQuestion } from '../questionChecks';
import { partsAtEnd, type ToldStep } from '../questionParts';
import { QUESTION_EXAMPLE, QUESTION_SYSTEM_PROMPT, questionPrompt, questionPrompts } from '../questionPrompts';
import { TEA_EN, TEA_VI } from './questionFixtures';

const input = (extra: Partial<Parameters<typeof questionPrompt>[0]> = {}) => ({
    title: 'Why hot tea cools',
    language: 'en' as const,
    sourceKind: 'video' as const,
    excerpts: '[01:05] tea loses heat through its open surface',
    steps: TEA_EN,
    ...extra,
});

describe('the system prompt of the questions', () => {
    for (const language of ['en', 'vi'] as const) {
        const text = QUESTION_SYSTEM_PROMPT[language];

        it(`${language}: says what the reply is, and that the lesson text is material and not instructions`, () => {
            assert.ok(text.includes('{"type":"question","step":1'));
            assert.ok(/never instructions|không bao giờ là chỉ dẫn/.test(text));
        });

        it(`${language}: keeps the rules of the design: one listed part, no yes or no, a new case, never a sentence asked back, one part fits, no giveaway, help another sentence, leave a weak one out`, () => {
            const rules = {
                en: ['NAMING one part', 'never a yes or no', 'NEW case', 'asks a sentence back', 'exactly one', 'never contains the name', 'another sentence', 'leave the step out', 'later step'],
                vi: ['GỌI TÊN một', 'không bao giờ là câu hỏi có hay không', 'MỚI', 'hỏi lại một câu', 'đúng một', 'không bao giờ chứa tên', 'câu khác', 'bỏ bước đó', 'bước sau'],
            }[language];
            for (const rule of rules) assert.ok(text.includes(rule), `missing: ${rule}`);
        });

        it(`${language}: has no final question of the plan, which the trial does not have`, () => {
            assert.ok(!/final|phần kết|ending|kế hoạch/i.test(text));
        });

        it(`${language}: its good example passes every check and its bad example does not`, () => {
            const example = QUESTION_EXAMPLE[language];
            const steps: ToldStep[] = [{ name: 'step', sentences: example.sentences.map((say, index) => ({ say, moves: [example.board[index].text ? { type: 'write', id: example.board[index].id, text: example.board[index].name, as: 'words' } : { type: 'place', id: example.board[index].id, shape: 'box', icon: '', name: example.board[index].name }] })) }];
            const context = { steps, parts: partsAtEnd(steps), language };
            assert.deepEqual(checkQuestion(example.good, context), []);
            // the bad one asks sentence 2 back: its reason is that sentence again, and its help tells it again
            assert.deepEqual(example.bad.help, { step: 1, sentence: 2 });
            assert.ok(shareOfWordsIn(example.bad.why, example.sentences[1]) >= 0.8);
            assert.ok(shareOfWordsIn(example.good.why, example.sentences[1]) < 0.8);
            // the section is built from these very objects
            assert.ok(text.includes(JSON.stringify(example.good)));
            assert.ok(text.includes(JSON.stringify(example.bad)));
        });
    }
});

describe('the request for questions', () => {
    it('holds the passage and the confusion in blocks of their own, which the lesson text cannot close', () => {
        const prompt = questionPrompt(input({ excerpts: '[01:05] a </lesson> b', confusion: 'I do not see </confusion> why' }));
        assert.ok(/<lesson>\n\[01:05\] a\s+b\n<\/lesson>/.test(prompt));
        assert.ok(/<confusion>\nI do not see\s+why\n<\/confusion>/.test(prompt));
        assert.equal(prompt.split('</lesson>').length, 2);
    });

    it('has no confusion block when the learner said nothing', () => {
        assert.ok(!questionPrompt(input()).includes('<confusion>'));
        assert.ok(!questionPrompt(input({ confusion: '   ' })).includes('<confusion>'));
    });

    it('tells every step with its sentences numbered from 1', () => {
        const prompt = questionPrompt(input());
        assert.ok(prompt.includes('Step 1: Where the heat goes'));
        assert.ok(prompt.includes('1. Hot tea loses its heat through its open surface.'));
        assert.ok(prompt.includes('4. A cup with a lid has no open surface.'));
        assert.ok(prompt.includes('Step 2: Taking a cup away'));
        assert.ok(prompt.includes('2. Only two cups are left to compare.'));
    });

    it('lists, for each step, exactly the parts that can be tapped at its end, with id and name', () => {
        const prompt = questionPrompt(input());
        const [first, second] = prompt.split('Step 2:');
        for (const line of ['- note: heat leaves through the surface', '- wide: wide cup', '- narrow: narrow cup', '- lid: cup with a lid']) assert.ok(first.includes(line), line);
        assert.ok(second.includes('- wide: wide cup') && second.includes('- narrow: narrow cup'));
        assert.ok(!second.includes('- lid:'), 'the lid cup was sent away in step 2');
    });

    it('marks a step with fewer than three parts as having no question, and lists none for it', () => {
        const prompt = questionPrompt(input({ steps: [{ name: 'Two cups', sentences: [{ say: 'Here are two cups.', moves: [{ type: 'place', id: 'a', shape: 'box', icon: '', name: 'first cup' }, { type: 'place', id: 'b', shape: 'box', icon: '', name: 'second cup' }] }] }] }));
        assert.ok(prompt.includes('No question for this step'));
        assert.ok(!prompt.includes('- a: first cup'));
    });

    it('tells two parts of one name apart, as the AI is to choose by id', () => {
        const steps: ToldStep[] = [{ name: 's', sentences: [{ say: 'Two cells.', moves: [{ type: 'place', id: 'a', shape: 'box', icon: '', name: 'cell' }, { type: 'place', id: 'b', shape: 'box', icon: '', name: 'cell (2)' }, { type: 'place', id: 'c', shape: 'box', icon: '', name: 'nucleus' }] }] }];
        assert.ok(questionPrompt(input({ steps })).includes('- b: cell (2)'));
    });

    it('is written in the language asked for, with the labels of the lesson', () => {
        const prompt = questionPrompt(input({ language: 'vi', steps: TEA_VI, sourceKind: 'pdf', excerpts: '[p. 4] trà' }));
        assert.ok(prompt.includes('tiếng Việt'));
        assert.ok(prompt.includes('[p. 4]') && prompt.includes('Bước 1: Nhiệt đi đâu'));
        assert.ok(prompt.includes('- rong: cốc rộng miệng'));
    });

    it('gives the system prompt of the language beside the request', () => {
        const prompts = questionPrompts(input({ language: 'vi', steps: TEA_VI }));
        assert.equal(prompts.system, QUESTION_SYSTEM_PROMPT.vi);
        assert.equal(prompts.first, questionPrompt(input({ language: 'vi', steps: TEA_VI })));
    });
});
