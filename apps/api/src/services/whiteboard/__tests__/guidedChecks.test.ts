/* eslint-disable no-undef */
import type { LessonUnit } from '@/services/chat/lessonSource';
import type { GuidedFinal, GuidedStep } from '../guidedFormat';
import { checkFinal, checkStep, type GuidedCheckContext } from '../guidedChecks';

const units: LessonUnit[] = [
    { start: 60, text: 'Water is unusual because its molecules form a hexagonal lattice when it gets cold.' },
    { start: 75, text: 'That lattice holds the molecules further apart than they are in liquid water.' },
    { start: 131, text: 'So water expands when it freezes, and ice is less dense than liquid water.' },
    { start: 150, text: 'This is why a lake freezes from the top down and fish survive underneath.' },
];
const context: GuidedCheckContext = { units, language: 'en' };

const final: GuidedFinal = {
    type: 'final',
    question: 'A bottle of water is put in a freezer. What happens to its volume as it freezes, and why?',
    answerIdea: ['Water expands when it freezes because the lattice holds molecules further apart'],
    answerTitle: 'Expands, lattice spacing',
    at: '02:11',
    quote: 'So water expands when it freezes, and ice is less dense than liquid water',
    better: 'board',
    needsScreen: false,
};

const choices = (right: number, texts = ['It holds the molecules in a fixed pattern', 'It makes the molecules move faster', 'It pulls the molecules into one lump']) =>
    texts.map((text, i) => ({ text, right: i === right, why: i === right ? 'Yes.' : `That would not fit what the lesson says about case ${i}.` }));

const step = (over: Partial<GuidedStep> = {}): GuidedStep => ({
    type: 'step',
    part: { id: 'lattice', title: 'Hexagonal lattice', note: 'forms when cold', source: 'lesson', at: '01:00', quote: 'its molecules form a hexagonal lattice when it gets cold' },
    links: [],
    explanation: 'When water gets cold, its molecules settle into a regular pattern with six sides. Hold on to this pattern, because it comes back later.',
    quiz: { question: 'What does the cold water do first?', choices: choices(0) },
    ...over,
});

const problemsOf = (candidate: GuidedStep, earlier: GuidedStep[] = [], ctx = context) => checkStep(candidate, { final, earlier }, ctx).problems;

describe('a good first step', () => {
    it('has no problems and is kept as it is', () => {
        const result = checkStep(step(), { final, earlier: [] }, context);
        expect(result.problems).toEqual([]);
        expect(result.step.part).toEqual(step().part);
    });
});

describe('the shape of a step', () => {
    it('needs exactly three choices', () => {
        const two = step({ quiz: { question: 'q?', choices: choices(0).slice(0, 2) } });
        expect(problemsOf(two).join(' ')).toMatch(/3 choices|three choices/i);
    });

    it('needs exactly one right choice, not none and not two', () => {
        const none = step({ quiz: { question: 'What now?', choices: choices(-1) } });
        const two = step({ quiz: { question: 'What now?', choices: choices(0).map(c => ({ ...c, right: c.text !== 'It pulls the molecules into one lump' })) } });
        expect(problemsOf(none).join(' ')).toMatch(/no right choice/i);
        expect(problemsOf(two).join(' ')).toMatch(/2 right choices/i);
    });

    it('needs three different choices', () => {
        const same = step({ quiz: { question: 'What now?', choices: choices(0, ['It holds them in a pattern', 'It holds them in a Pattern!', 'It makes them move faster']) } });
        expect(problemsOf(same).join(' ')).toMatch(/same|different/i);
    });

    it('needs a reason for every wrong choice', () => {
        const bare = choices(0).map(c => (c.right ? c : { ...c, why: '  ' }));
        expect(problemsOf(step({ quiz: { question: 'What now?', choices: bare } })).join(' ')).toMatch(/why/i);
    });

    it('needs an explanation, a question and a title', () => {
        const empty = step({ explanation: ' ', quiz: { question: '', choices: choices(0) }, part: { ...step().part, title: '' } });
        const text = problemsOf(empty).join(' ');
        expect(text).toMatch(/explanation/i);
        expect(text).toMatch(/question/i);
        expect(text).toMatch(/title/i);
    });

    it('needs a place and a quote for a part from the lesson', () => {
        const bare = step({ part: { ...step().part, at: '', quote: '' } });
        expect(problemsOf(bare).join(' ')).toMatch(/place|quote/i);
    });
});

describe('ids and links', () => {
    it('refuses an id an earlier step already has', () => {
        expect(problemsOf(step(), [step()]).join(' ')).toMatch(/same id "lattice"/);
    });

    it('accepts a link to a part of an earlier step and to its own part', () => {
        const second = step({
            part: { id: 'gap', title: 'Wider spacing', note: '', source: 'lesson', at: '01:15', quote: 'holds the molecules further apart' },
            links: [{ from: 'lattice', to: 'gap', label: 'so it' }],
        });
        expect(problemsOf(second, [step()])).toEqual([]);
    });

    it('refuses a link to a part that does not exist yet', () => {
        const bad = step({ links: [{ from: 'lattice', to: 'later', label: 'then' }] });
        expect(problemsOf(bad).join(' ')).toMatch(/no part "later"/);
    });
});

describe('the lesson', () => {
    it('relabels a part whose quote is not in the lesson "Added by AI" and does not call it a problem', () => {
        const invented = step({ part: { ...step().part, quote: 'water is made of tiny hexagonal bricks' } });
        const result = checkStep(invented, { final, earlier: [] }, context);
        expect(result.problems).toEqual([]);
        expect(result.step.part).toMatchObject({ source: 'added', at: '', quote: '' });
    });

    it('keeps a part whose quote is at its place', () => {
        const result = checkStep(step(), { final, earlier: [] }, context);
        expect(result.step.part.source).toBe('lesson');
    });

    it('refuses a part that comes before one the lesson says first', () => {
        const early = step({ part: { id: 'a', title: 'Spacing', note: '', source: 'lesson', at: '01:15', quote: 'holds the molecules further apart' } });
        const later = step({ part: { id: 'b', title: 'Lattice', note: '', source: 'lesson', at: '01:00', quote: 'form a hexagonal lattice when it gets cold' } });
        expect(problemsOf(later, [early]).join(' ')).toMatch(/order of the lesson|says it first/i);
    });

    it('does not count a part added by the AI in the order', () => {
        const added = step({ part: { id: 'a', title: 'Spacing', note: '', source: 'added', at: '', quote: '' } });
        expect(problemsOf(step({ part: { ...step().part, id: 'b' } }), [added])).toEqual([]);
    });
});

describe('the language', () => {
    it('refuses a step written in English for a Vietnamese session', () => {
        expect(problemsOf(step(), [], { units, language: 'vi' }).join(' ')).toMatch(/written in English/);
    });

    it('accepts a Vietnamese step for a Vietnamese session', () => {
        const vi = step({
            explanation: 'Khi nước lạnh đi, các phân tử của nó sắp xếp thành một mạng đều đặn với sáu cạnh. Hãy nhớ mạng này, vì nó sẽ quay lại sau.',
            quiz: {
                question: 'Điều gì xảy ra với nước khi nó lạnh đi?',
                choices: choices(0, ['Các phân tử sắp xếp thành một mạng đều', 'Các phân tử chuyển động nhanh hơn', 'Các phân tử dồn lại thành một cục']).map(c => ({ ...c, why: c.right ? 'Đúng vậy.' : 'Bài học không nói vậy.' })),
            },
        });
        expect(problemsOf(vi, [], { units, language: 'vi' })).toEqual([]);
    });
});

describe('the final answer stays hidden', () => {
    const leak = (text: string) => problemsOf(step({ explanation: `${step().explanation} ${text}` }));

    it('refuses the words of the answer in the explanation', () => {
        expect(leak('So the water expands, lattice spacing and all.').join(' ')).toMatch(/explanation .*answer/i);
    });

    it('refuses the words of the answer in the part, a link, the quiz question, a choice and a reason', () => {
        const part = step({ part: { ...step().part, note: 'expands, lattice spacing' } });
        const link = step({ links: [{ from: 'lattice', to: 'lattice', label: 'expands, lattice spacing' }] });
        const question = step({ quiz: { question: 'Does it show expands, lattice spacing?', choices: choices(0) } });
        const choice = step({ quiz: { question: 'What now?', choices: choices(0, ['Expands, lattice spacing', 'It makes the molecules move faster', 'It pulls them into one lump']) } });
        const why = step({ quiz: { question: 'What now?', choices: choices(0).map(c => (c.right ? c : { ...c, why: 'No: it is expands, lattice spacing.' })) } });
        expect(problemsOf(part).join(' ')).toMatch(/part .*answer/i);
        expect(problemsOf(link).join(' ')).toMatch(/link .*answer/i);
        expect(problemsOf(question).join(' ')).toMatch(/quiz .*answer/i);
        expect(problemsOf(choice).join(' ')).toMatch(/quiz .*answer/i);
        expect(problemsOf(why).join(' ')).toMatch(/quiz .*answer/i);
    });

    it('refuses the whole line that holds the answer in the explanation', () => {
        expect(leak('The lesson says: so water expands when it freezes, and ice is less dense than liquid water.').join(' ')).toMatch(/answer/i);
    });

    it('refuses a part that points at the line that holds the answer', () => {
        const atLine = step({ part: { ...step().part, at: '02:11', quote: 'water expands when it freezes, and ice is less dense' } });
        expect(problemsOf(atLine).join(' ')).toMatch(/line that holds the final answer/i);
    });

    it('lets a step name a word that only looks like the answer when it is not the whole phrase', () => {
        expect(leak('Lattice is the word to remember here.')).toEqual([]);
    });
});

describe('words that work when heard', () => {
    const spoken = (explanation: string) => problemsOf(step({ explanation }));

    it('refuses symbols a voice would read out', () => {
        expect(spoken('Water is H2O -> ice, and a * b = c. Remember the lattice that forms when it is cold.').join(' ')).toMatch(/symbol/i);
    });

    it('refuses markdown', () => {
        expect(spoken('**Water** forms a lattice when it is cold, and that lattice has six sides all around it.').join(' ')).toMatch(/symbol|markdown/i);
    });

    it('refuses pointing at a picture, in English and in Vietnamese', () => {
        expect(spoken('As shown in the picture, water forms a lattice when it is cold, with six sides.').join(' ')).toMatch(/picture|screen|shown/i);
        const vi = { units, language: 'vi' as const };
        const text = checkStep(step({ explanation: 'Như hình trên màn hình, nước tạo thành một mạng đều đặn khi nó lạnh đi, với sáu cạnh.' }), { final, earlier: [] }, vi).problems.join(' ');
        expect(text).toMatch(/picture|screen|shown/i);
    });
});

describe('a quiz that gives itself away', () => {
    it('refuses a right choice that is much longer than the longest wrong one', () => {
        const long = step({
            quiz: {
                question: 'What does the cold water do first?',
                choices: choices(0, ['It settles into a regular pattern that has six sides and repeats all through the water', 'It moves faster', 'It forms one lump']),
            },
        });
        expect(problemsOf(long).join(' ')).toMatch(/longer/i);
    });

    it('accepts choices of about the same length wherever the right one stands', () => {
        for (const right of [0, 1, 2]) {
            expect(problemsOf(step({ quiz: { question: 'What does it do?', choices: choices(right) } }))).toEqual([]);
        }
    });
});

describe('the final object', () => {
    it('has no problems when it is complete and its quote is in the lesson at its place', () => {
        expect(checkFinal(final, context)).toEqual([]);
    });

    it('needs a quote that is in the lesson at its place', () => {
        expect(checkFinal({ ...final, quote: 'water is made of tiny bricks' }, context).join(' ')).toMatch(/not in the lesson/);
        expect(checkFinal({ ...final, at: '00:60' }, context).join(' ')).toMatch(/not at/);
    });

    it('needs one or two points of idea and a title', () => {
        expect(checkFinal({ ...final, answerIdea: [] }, context).join(' ')).toMatch(/one or two/);
        expect(checkFinal({ ...final, answerTitle: ' ' }, context).join(' ')).toMatch(/title/);
    });

    it('does not state its own answer in its question', () => {
        expect(checkFinal({ ...final, question: 'Does it show expands, lattice spacing?' }, context).join(' ')).toMatch(/question .*answer/i);
    });

    it('is in the language asked for', () => {
        expect(checkFinal(final, { units, language: 'vi' }).join(' ')).toMatch(/written in English/);
    });
});
