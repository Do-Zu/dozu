import assert from 'node:assert/strict';
import { checkComplete, checkPlan, checkSpoken, checkStep, emptyBoard, repairStep, saysWord, shareOfWordsIn, wordsAreIn, type BoardState } from '../checks';
import type { ExplainPlan, ExplainStep, Move, Sentence } from '../format';
import { contextEn, PASSAGE_VI, planOf, unitsFromExcerpts } from './helpers';

const plan: ExplainPlan = planOf(['The tank', 'The height'], { title: 'Why water runs' });
const sentence = (say: string, move: Move, extra: Partial<Sentence> = {}): Sentence => ({ say, source: 'added', at: '', quote: '', move, ...extra });
const place = (id: string, name = id): Move => ({ type: 'place', id, shape: 'box', icon: '', name });
const step = (sentences: Sentence[], extra: Partial<ExplainStep> = {}): ExplainStep => ({ type: 'step', name: 'The tank', sentences, ...extra });
const check = (s: ExplainStep, board: BoardState = emptyBoard(), index = 0) => checkStep(s, { plan, index, board }, contextEn());
const problemsOf = (s: ExplainStep, board?: BoardState, index?: number) => check(s, board, index).problems;

/** The board after a step that places a tank and a tap and writes a formula. */
const boardWith = (): BoardState => {
    const done = check(step([sentence('There is a tank.', place('tank', 'Tank')), sentence('There is a tap.', place('tap', 'Tap')), sentence('The pressure is a number.', { type: 'write', id: 'rule', text: 'height times density', as: 'words' })]));
    assert.deepEqual(done.problems, []);
    return done.board;
};

describe('plan', () => {
    it('passes a named plan', () => assert.deepEqual(checkPlan(plan, contextEn()), []));
    it('fails without steps, with an empty or repeated name, or without a title', () => {
        assert.ok(checkPlan({ ...plan, steps: [] }, contextEn()).length > 0);
        assert.ok(checkPlan(planOf(['a', ' ']), contextEn()).length > 0);
        assert.ok(checkPlan(planOf(['The tank', 'the  TANK']), contextEn()).length > 0);
        assert.ok(checkPlan({ ...plan, title: ' ' }, contextEn()).length > 0);
    });
    it('lets a words-only plan have no steps', () => assert.deepEqual(checkPlan({ ...plan, steps: [], better: 'words' }, contextEn()), []));
    it('fails a plan in the wrong language', () => {
        const vi: ExplainPlan = planOf(['Cái bể chứa nước', 'Chiều cao của bể nước'], { title: 'Vì sao nước chảy ra khỏi bể chứa' });
        assert.ok(checkPlan(vi, contextEn()).some(problem => problem.includes('Vietnamese')));
    });
});

describe('the shape and the name of a step', () => {
    it('passes a step that matches the plan', () => assert.deepEqual(problemsOf(step([sentence('There is a tank.', place('tank'))])), []));
    it('fails a name that is not the plan\'s, and a step more than the plan names', () => {
        assert.ok(problemsOf(step([sentence('There is a tank.', place('tank'))], { name: 'Something else' })).some(problem => problem.includes('"The tank"')));
        assert.ok(problemsOf(step([sentence('There is a tank.', place('tank'))]), emptyBoard(), 2).some(problem => problem.includes('2 steps')));
    });
    it('accepts the name with other case and spacing', () => assert.deepEqual(problemsOf(step([sentence('There is a tank.', place('tank'))], { name: ' the  TANK ' })), []));
    it('fails a step with no sentence or an empty sentence', () => {
        assert.ok(problemsOf(step([])).some(problem => problem.includes('no sentences')));
        assert.ok(problemsOf(step([sentence('  ', place('tank'))])).some(problem => problem.includes('no words to say')));
    });
});

describe('moves use only what is on the board', () => {
    it('passes moves on things that were placed, in this step and before', () => {
        const board = boardWith();
        const result = check(
            step(
                [
                    sentence('The tank feeds the tap.', { type: 'connect', from: 'tank', to: 'tap', label: 'feeds', reads: 'the tank feeds the tap' }),
                    sentence('Water travels to the tap.', { type: 'send', from: 'tank', to: 'tap', what: 'water' }),
                    sentence('We look at both.', { type: 'search', through: ['tank', 'tap'], found: 'tap' }),
                    sentence('The tank stays and the tap goes.', { type: 'keep', stay: ['tank'], go: ['tap'] }),
                    sentence('Side by side they differ.', { type: 'compare', a: 'tank', b: 'tap', on: 'height', aShows: 'high', bShows: 'low' }),
                    sentence('The rule is marked.', { type: 'mark', id: 'rule', words: 'height' }),
                ],
                { name: 'The height' }
            ),
            board,
            1
        );
        assert.deepEqual(result.problems, []);
    });

    it('fails a move on a thing that is not on the board, and says what is', () => {
        const found = problemsOf(step([sentence('It feeds the tap.', { type: 'connect', from: 'tank', to: 'tap', label: 'feeds', reads: 'the tank feeds the tap' })]));
        assert.equal(found.length, 2);
        assert.ok(found[0].includes('"tank"') && found[0].includes('board is empty'));
        const second = problemsOf(step([sentence('Water goes.', { type: 'send', from: 'tank', to: 'pipe', what: 'water' })], { name: 'The height' }), boardWith(), 1);
        assert.ok(second.some(problem => problem.includes('"pipe"') && problem.includes('tank, tap, rule')));
    });

    it('fails a thing used before the sentence that places it', () => {
        const found = problemsOf(step([sentence('It feeds the tap.', { type: 'connect', from: 'a', to: 'b', label: 'x', reads: 'a to b' }), sentence('A.', place('a')), sentence('B.', place('b'))]));
        assert.ok(found.length >= 2);
    });

    it('fails a new id that is already on the board, in a place and in a write', () => {
        const board = boardWith();
        assert.ok(problemsOf(step([sentence('Another tank.', place('tank'))], { name: 'The height' }), board, 1).some(problem => problem.includes('already on the board')));
        assert.ok(problemsOf(step([sentence('Another rule.', { type: 'write', id: 'tap', text: 'x', as: 'words' })], { name: 'The height' }), board, 1).some(problem => problem.includes('already on the board')));
        assert.ok(problemsOf(step([sentence('One.', place('same')), sentence('Two.', place('same'))])).some(problem => problem.includes('already on the board')));
    });

    it('fails an id with nothing to keep, and an empty place; mends an icon without a name', () => {
        assert.ok(problemsOf(step([sentence('A tank.', place('???'))])).some(problem => problem.includes('one short word')));
        const noIcon = check(step([sentence('A tank.', { type: 'place', id: 'tank', shape: 'icon', icon: '', name: 'Tank' })]));
        assert.deepEqual([noIcon.problems, noIcon.repairs], [[], 1], 'an icon with no name is drawn as a box');
        assert.ok(problemsOf(step([sentence('A tank.', { type: 'place', id: 'tank', shape: 'box', icon: '', name: ' ' })])).some(problem => problem.includes('no name')));
    });

    it('fails a connect or send with the same thing at both ends, or no label', () => {
        const board = boardWith();
        const bad = (move: Move) => problemsOf(step([sentence('x y z.', move)], { name: 'The height' }), board, 1);
        assert.ok(bad({ type: 'connect', from: 'tank', to: 'tank', label: 'x', reads: 'r' }).length > 0);
        assert.ok(bad({ type: 'connect', from: 'tank', to: 'tap', label: '', reads: 'r' }).length > 0);
        assert.ok(bad({ type: 'connect', from: 'tank', to: 'tap', label: 'x', reads: ' ' }).some(problem => problem.includes('"reads"')), 'an arrow with nothing it reads is sent back');
        assert.ok(bad({ type: 'send', from: 'tank', to: 'tank', what: 'w' }).length > 0);
        assert.ok(bad({ type: 'send', from: 'tank', to: 'tap', what: '' }).length > 0);
    });

    it('checks a search: two or more things, the one that fits is among them or empty', () => {
        const board = boardWith();
        const bad = (move: Move) => problemsOf(step([sentence('x y z.', move)], { name: 'The height' }), board, 1);
        assert.deepEqual(bad({ type: 'search', through: ['tank', 'tap'], found: '' }), []);
        assert.ok(bad({ type: 'search', through: ['tank'], found: 'tank' }).length > 0);
        assert.ok(bad({ type: 'search', through: ['tank', 'tap'], found: 'rule' }).some(problem => problem.includes('not among')));
        assert.ok(bad({ type: 'search', through: ['tank', 'tank'], found: '' }).length > 0);
    });

    it('checks keep and compare', () => {
        const board = boardWith();
        const bad = (move: Move) => problemsOf(step([sentence('x y z.', move)], { name: 'The height' }), board, 1);
        assert.ok(bad({ type: 'keep', stay: ['tank'], go: [] }).length > 0);
        assert.ok(bad({ type: 'keep', stay: ['tank'], go: ['tank'] }).some(problem => problem.includes('both stay and go')));
        assert.ok(bad({ type: 'compare', a: 'tank', b: 'tank', on: 'p', aShows: 'x', bShows: 'y' }).length > 0);
        assert.ok(bad({ type: 'compare', a: 'tank', b: 'tap', on: '', aShows: 'x', bShows: 'y' }).length > 0);
    });

    it('checks that marked words are in the text they mark', () => {
        const board = boardWith();
        const bad = (move: Move) => problemsOf(step([sentence('x y z.', move)], { name: 'The height' }), board, 1);
        assert.deepEqual(bad({ type: 'mark', id: 'rule', words: 'Density' }), []);
        assert.ok(bad({ type: 'mark', id: 'rule', words: 'pressure' }).some(problem => problem.includes('not in the text')));
        assert.ok(bad({ type: 'mark', id: 'tank', words: 'tank' }).some(problem => problem.includes('not written text')));
        assert.ok(bad({ type: 'mark', id: 'nothing', words: 'x' }).some(problem => problem.includes('not on the board')));
    });

    it('matches the words of a formula', () => {
        assert.ok(wordsAreIn('F = m a', 'F = m a'));
        assert.ok(wordsAreIn('m a', 'F = m a'));
        assert.ok(!wordsAreIn('v', 'F = m a'));
        assert.ok(!wordsAreIn('', 'F = m a'));
    });
});

describe('pictures in a step', () => {
    const request = { words: ['water', 'tank'], shows: 'a water tank', kind: 'photo' as const };
    const pictureMove = (extra: Partial<Extract<Move, { type: 'picture' }>> = {}): Move => ({ type: 'picture', of: 'tank', ...request, ...extra });
    const withPicture = (move: Move = pictureMove()) => step([sentence('There is a tank.', place('tank')), sentence('Here is a real one.', move)]);
    const planned = planOf(['The tank', 'The height'], { pictures: [{ of: 'a water tank', step: 1 }] });

    it('passes a picture move that holds its own request', () => assert.deepEqual(problemsOf(withPicture()), []));
    it('fails two picture moves, and a picture of something not on the board', () => {
        const two = step([sentence('A tank.', place('tank')), sentence('Real one.', pictureMove()), sentence('Another.', pictureMove())]);
        assert.ok(problemsOf(two).some(problem => problem.includes('at most one')));
        assert.ok(problemsOf(withPicture(pictureMove({ of: 'pipe' }))).some(problem => problem.includes('"pipe"')));
    });
    it('fails a move with too few or too many words, or nothing to show', () => {
        assert.ok(problemsOf(withPicture(pictureMove({ words: ['tank'] }))).some(problem => problem.includes('search words')));
        assert.ok(problemsOf(withPicture(pictureMove({ words: ['a', 'b', 'c', 'd', 'e', 'f'] }))).some(problem => problem.includes('search words')));
        assert.ok(problemsOf(withPicture(pictureMove({ shows: ' ' }))).some(problem => problem.includes('what the picture must show')));
    });
    it('sends back a step that the plan gave a picture to, when it has no picture move', () => {
        const without = step([sentence('There is a tank.', place('tank'))]);
        assert.ok(checkStep(without, { plan: planned, index: 0, board: emptyBoard() }, contextEn()).problems.some(problem => problem.includes('a water tank')));
        assert.deepEqual(checkStep(withPicture(), { plan: planned, index: 0, board: emptyBoard() }, contextEn()).problems, []);
        assert.deepEqual(checkStep(withPicture(), { plan, index: 0, board: emptyBoard() }, contextEn()).problems, [], 'a picture the plan did not name is not refused');
    });
});

describe('what the plan decides before the steps', () => {
    it('fails a plan with no reason, no ending, or a step with no board', () => {
        assert.ok(checkPlan({ ...plan, reason: undefined }, contextEn()).some(problem => problem.includes('"reason"')));
        assert.ok(checkPlan({ ...plan, ending: undefined }, contextEn()).some(problem => problem.includes('"ending"')));
        assert.ok(checkPlan({ ...plan, ending: { case: 'a case', differs: ' ' } }, contextEn()).some(problem => problem.includes('"ending"')));
        assert.ok(checkPlan({ ...plan, steps: [{ name: 'The tank', board: ' ' }, { name: 'The height', board: 'x' }] }, contextEn()).some(problem => problem.includes('"board"')));
    });

    it('fails a reason, an introduction or a picture in a step that the plan does not have', () => {
        assert.ok(checkPlan({ ...plan, reason: { say: 'r', step: 3 } }, contextEn()).some(problem => problem.includes('step 3')));
        assert.ok(checkPlan({ ...plan, introduce: [{ word: 'tank', is: 'a tank', step: 0 }] }, contextEn()).some(problem => problem.includes('"tank"')));
        assert.ok(checkPlan({ ...plan, pictures: [{ of: 'a tank', step: 5 }] }, contextEn()).some(problem => problem.includes('picture')));
        assert.ok(checkPlan({ ...plan, pictures: [{ of: 'a tank', step: 1 }, { of: 'a pipe', step: 1 }] }, contextEn()).some(problem => problem.includes('at most one')));
    });

    it('does not ask a words-only plan for any of it', () => assert.deepEqual(checkPlan({ ...plan, steps: [], reason: undefined, ending: undefined, better: 'words' }, contextEn()), []));

    it('measures how much of a sentence stands in another text, without refusing anything', () => {
        assert.equal(shareOfWordsIn('The water runs down.', 'the WATER runs down the pipe'), 1);
        assert.equal(shareOfWordsIn('The water runs down.', 'It stops.'), 0);
        assert.equal(shareOfWordsIn('a b c d', 'a b'), 0.5);
        assert.equal(shareOfWordsIn(' ', 'a'), 0);
    });

    describe('introduced words', () => {
        const introducing = planOf(['The tank', 'The height'], { introduce: [{ word: 'pressure', is: 'the push of the water', step: 2 }] });
        const first = step([sentence('There is a tank.', place('tank'))]);
        const said = (say: string, name = 'The height') => step([sentence(say, place('p1'))], { name });

        it('wants the word said in the step that introduces it', () => {
            const found = checkStep(said('The water pushes down.'), { plan: introducing, index: 1, board: emptyBoard(), earlier: ['There is a tank.'] }, contextEn()).problems;
            assert.ok(found.some(problem => problem.includes('"pressure"') && problem.includes('the push of the water')), found.join(' | '));
            assert.deepEqual(checkStep(said('The pressure is the push of the water.'), { plan: introducing, index: 1, board: emptyBoard(), earlier: ['There is a tank.'] }, contextEn()).problems, []);
        });

        it('fails a word used in a sentence before the step that introduces it, at that sentence', () => {
            const early = step([sentence('The pressure grows with the height.', place('p0'))]);
            const found = checkStep(early, { plan: introducing, index: 0, board: emptyBoard() }, contextEn()).problems;
            assert.ok(found.some(problem => problem.includes('Sentence 1') && problem.includes('"pressure"')), found.join(' | '));
            assert.deepEqual(checkStep(first, { plan: introducing, index: 0, board: emptyBoard() }, contextEn()).problems, []);
        });

        it('fails the introducing step when an earlier one already used the word', () => {
            const found = checkStep(said('The pressure is the push of the water.'), { plan: introducing, index: 1, board: emptyBoard(), earlier: ['The pressure grows.'] }, contextEn()).problems;
            assert.ok(found.some(problem => problem.includes('already used')), found.join(' | '));
        });

        it('reads the word as a whole word, in any case', () => {
            assert.deepEqual(checkStep(step([sentence('Compression is not pressure.', place('c'))]), { plan: planOf(['The tank'], { introduce: [{ word: 'press', is: 'x', step: 2 }] }), index: 0, board: emptyBoard() }, contextEn()).problems, []);
            assert.ok(saysWord('Pressure', 'the PRESSURE grows'));
            assert.ok(!saysWord('press', 'compression is pressure'));
        });
    });
});

describe('small slips mended in code', () => {
    const placeWith = (id: string, shape = 'box', icon = ''): Sentence => sentence('A thing.', { type: 'place', id, shape, icon, name: 'Thing' });

    it('writes an id with a space or an accent as one word, everywhere it is used, and counts it', () => {
        const slipped = step([placeWith('twentynine tax'), sentence('Then.', { type: 'place', id: 'bình', shape: 'box', icon: '', name: 'Bình' }), sentence('Then it goes.', { type: 'send', from: 'twentynine tax', to: 'bình', what: 'money' })]);
        const { step: mended, repairs } = repairStep(slipped);
        assert.equal(repairs, 4);
        assert.deepEqual(mended.sentences.map(entry => entry.move), [
            { type: 'place', id: 'twentynine_tax', shape: 'box', icon: '', name: 'Thing' },
            { type: 'place', id: 'binh', shape: 'box', icon: '', name: 'Bình' },
            { type: 'send', from: 'twentynine_tax', to: 'binh', what: 'money' },
        ]);
        const checked = checkStep(slipped, { plan, index: 0, board: emptyBoard() }, contextEn());
        assert.deepEqual(checked.problems, []);
        assert.equal(checked.repairs, 4);
        assert.deepEqual([...checked.board.keys()], ['twentynine_tax', 'binh']);
    });

    it('draws a box for a shape that is not one of the nine, or an icon with no name, and counts it', () => {
        const { step: mended, repairs } = repairStep(step([placeWith('a', 'hexagon'), placeWith('b', 'icon', ' '), placeWith('c', 'Circle'), placeWith('d', 'icon', 'tap')]));
        assert.equal(repairs, 3);
        assert.deepEqual(mended.sentences.map(entry => (entry.move.type === 'place' ? entry.move.shape : '')), ['box', 'box', 'circle', 'icon']);
    });

    it('says the underscore of a name from code as a space, in a sentence, and counts it', () => {
        const { step: mended, repairs } = repairStep(step([sentence('The call add_item adds one thing, and my_list_two grows.', place('a'))]));
        assert.equal(mended.sentences[0].say, 'The call add item adds one thing, and my list two grows.');
        assert.equal(repairs, 1);
        assert.ok(checkSpoken('Markdown *bold* and a_b', 'S').length > 0, 'a symbol that is not a code-name underscore is still a problem');
    });

    it('leaves a good step alone and counts nothing', () => {
        const good = step([placeWith('tank'), placeWith('tap', 'circle')]);
        const { step: same, repairs } = repairStep(good);
        assert.equal(repairs, 0);
        assert.deepEqual(same, good);
    });

    it('does not mend what has no certain meaning: an id with nothing to keep still fails', () => {
        assert.ok(problemsOf(step([placeWith('???')])).some(problem => problem.includes('"???"')));
    });
});

describe('words that work when heard', () => {
    it('passes plain spoken words', () => assert.deepEqual(checkSpoken('The water runs down the pipe, then it stops.', 'S'), []));
    it('fails symbols and markdown', () => {
        for (const bad of ['Force = mass times acceleration.', 'It costs 5 + 3.', 'Use **bold** words.', 'The ratio a > b.', 'Go from A -> B.', 'Use x^2 here.']) assert.ok(checkSpoken(bad, 'S').length > 0, bad);
    });
    it('fails a list and a line break', () => {
        assert.ok(checkSpoken('- first thing', 'S').length > 0);
        assert.ok(checkSpoken('1. first thing', 'S').length > 0);
        assert.ok(checkSpoken('one\ntwo', 'S').length > 0);
        assert.deepEqual(checkSpoken('In 1914 the war began.', 'S'), []);
    });
    it('fails pointing at what a listener cannot see, in both languages', () => {
        for (const bad of ['As shown above, the water runs.', 'Look at the diagram here.', 'This one is the tank.', 'The water, as seen in the picture, runs.', 'Nước chảy như hình trên.', 'Xem sơ đồ trên đây.']) assert.ok(checkSpoken(bad, 'S').length > 0, bad);
    });
    it('puts the problem of a step against the sentence it is in', () => {
        const found = problemsOf(step([sentence('There is a tank.', place('tank')), sentence('Pressure = height.', { type: 'write', id: 'p', text: 'p = h', as: 'formula' })]));
        assert.ok(found[0].startsWith('Sentence 2 of step "The tank"'));
    });
});

describe('the language of a step', () => {
    it('fails a Vietnamese step in an English session, and passes English', () => {
        const vi = step([sentence('Cái bể này chứa nước cho cả ngôi nhà.', place('tank')), sentence('Ống dẫn nước từ bể đến vòi nước.', place('tap'))]);
        assert.ok(problemsOf(vi).some(problem => problem.includes('Vietnamese')));
        assert.deepEqual(problemsOf(step([sentence('The tank holds the water for the whole house.', place('tank')), sentence('A pipe leads from the tank to the tap.', place('tap'))])), []);
    });
    it('passes Vietnamese in a Vietnamese session', () => {
        const context = { units: unitsFromExcerpts(PASSAGE_VI), language: 'vi' as const };
        const vi = step([sentence('Cái bể này chứa nước cho cả ngôi nhà.', place('tank')), sentence('Ống dẫn nước từ bể đến vòi nước.', place('tap'))]);
        assert.deepEqual(checkStep(vi, { plan, index: 0, board: emptyBoard() }, context).problems, []);
    });
});

describe('the language of a step that quotes examples in another language', () => {
    const vi = { units: unitsFromExcerpts(PASSAGE_VI), language: 'vi' as const };
    const viPlan: ExplainPlan = planOf(['Thì hiện tại đơn', 'Câu hỏi'], { title: 'Thì hiện tại đơn' });
    const inVi = (sentences: string[], extra: Partial<ExplainStep> = {}) => step(sentences.map((say, i) => sentence(say, place(`t${i}`))), { name: 'Thì hiện tại đơn', ...extra });

    it('passes a Vietnamese step in an English grammar lesson whose sentences quote short English examples', () => {
        const lines = ['Hãy so sánh "She goes to school every day" với "They go to school every day" và "He does not go to school on Sunday".', 'Ví dụ "She goes to school every day". Ví dụ "He does not like coffee in the morning". Ví dụ "Does she work at the bank near the station"'];
        assert.deepEqual(checkStep(inVi(lines), { plan: viPlan, index: 0, board: emptyBoard() }, vi).problems, []);
    });

    it('passes the same quotes in curly and angle quotes', () => {
        const lines = ['Hãy so sánh “She goes to school every day” với «They go to school every day» và “He does not go to school on Sunday”.', 'Ví dụ «She goes to school every day». Ví dụ “He does not like coffee in the morning”. Ví dụ «Does she work at the bank near the station»'];
        assert.deepEqual(checkStep(inVi(lines), { plan: viPlan, index: 0, board: emptyBoard() }, vi).problems, []);
    });

    it('passes a plan that quotes English examples', () => {
        const quotedPlan: ExplainPlan = planOf(['Câu "She goes to school every day"', 'Câu "They go to school every day"'], { title: 'So sánh "She goes" và "They go" trong tiếng Anh' });
        assert.deepEqual(checkPlan(quotedPlan, vi), []);
    });

    it('still fails a step that is written in English, quotes or not', () => {
        const english = ['The tank holds the water for the whole house and a pipe leads to the tap.', 'When the tap opens the water runs down the pipe because the tank is higher.'];
        assert.ok(checkStep(inVi(english), { plan: viPlan, index: 0, board: emptyBoard() }, vi).problems.some(problem => problem.includes('English')));
        assert.ok(checkStep(inVi(english.map(line => `"${line}"`)), { plan: viPlan, index: 0, board: emptyBoard() }, vi).problems.some(problem => problem.includes('English')), 'a whole sentence in quotes is not a short example');
    });

    it('does the same the other way: an English step may quote a short Vietnamese phrase', () => {
        const lines = ['The Vietnamese phrase "Cái bể này chứa nước" means that this tank holds water.', 'Another phrase, "Ống dẫn nước từ bể đến vòi", means a pipe leads from the tank to the tap.'];
        const result = checkStep(step(lines.map((say, i) => sentence(say, place(`t${i}`)))), { plan, index: 0, board: emptyBoard() }, contextEn());
        assert.ok(!result.problems.some(problem => problem.includes('Vietnamese')), result.problems.join(' | '));
    });
});

describe('quotes', () => {
    const quoted = (quote: string, at: string, source: 'lesson' | 'added' = 'lesson') => step([sentence('The tank is higher than the tap.', place('tank'), { source, at, quote })]);

    it('keeps a quote that is in the lesson at its place', () => {
        const result = check(quoted('the tank is higher than the tap', '01:20'));
        assert.deepEqual(result.problems, []);
        assert.equal(result.step.sentences[0].source, 'lesson');
        assert.equal(result.relabelled, 0);
    });
    it('relabels a quote that is not at its place or not in the lesson as "added", and counts it without failing', () => {
        for (const [quote, at] of [['the tank is higher than the tap', '01:38'], ['the moon is made of cheese', '01:20'], ['', '01:20']]) {
            const result = check(quoted(quote, at));
            assert.deepEqual(result.problems, [], quote);
            assert.equal(result.step.sentences[0].source, 'added');
            assert.equal(result.step.sentences[0].quote, '');
            assert.equal(result.relabelled, 1);
        }
    });
    it('leaves an "added" sentence as it is', () => assert.equal(check(quoted('', '', 'added')).relabelled, 0));
});

describe('all the steps of the plan', () => {
    it('passes when every named step is written, fails when some are missing', () => {
        assert.deepEqual(checkComplete(plan, 2), []);
        assert.ok(checkComplete(plan, 1)[0].includes('2 steps'));
    });
});

describe('the place a sentence of the lesson comes from, as the page marks it', () => {
    const lessonSentence = (at: string) =>
        sentence('Water leaves the tank.', place('tank', 'Tank'), { source: 'lesson', at, quote: 'the water runs down the pipe' });

    const TEXT = 'the water runs down the pipe because the tank is higher';
    const at = (written: string, units: Array<{ start?: number; page?: number; text: string }>) =>
        checkStep(step([lessonSentence(written)]), { plan, index: 0, board: emptyBoard() }, { units, language: 'en' }).step.sentences[0];

    it.each([
        ['5:03', 303, '05:03'],
        ['[05:03]', 303, '05:03'],
        ['05:03', 303, '05:03'],
        [' [5:03] ', 303, '05:03'],
        ['0:35', 35, '00:35'],
        ['00:35', 35, '00:35'],
        ['1:02:03', 3723, '1:02:03'],
        ['[01:02:03]', 3723, '1:02:03'],
    ])('writes %s, where the line starts at %s seconds, as %s', (written, start, shown) => {
        const sentenceOf = at(written, [{ start, text: TEXT }]);
        assert.equal(sentenceOf.source, 'lesson', 'the quote is still found at that place');
        assert.equal(sentenceOf.at, shown);
    });

    it('writes a page as the chip shows it', () => {
        const units = [{ page: 4, text: 'the water runs down the pipe because the tank is higher' }];
        for (const written of ['4', 'p. 4', 'p.4', 'page 4', '[p. 4]', 'trang 4']) {
            const result = checkStep(step([lessonSentence(written)]), { plan, index: 0, board: emptyBoard() }, { units, language: 'en' });
            assert.equal(result.step.sentences[0].at, 'p. 4', written);
            assert.equal(result.step.sentences[0].source, 'lesson');
        }
    });

    it('leaves a sentence that became "added" with no place', () => {
        const added = check(step([sentence('Water.', place('tank', 'Tank'), { source: 'lesson', at: '9:99', quote: 'not in the lesson at all' })])).step.sentences[0];
        assert.equal(added.at, '');
        assert.equal(added.source, 'added');
    });
});
