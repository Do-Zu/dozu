import assert from 'node:assert/strict';
import { checkQuestion, idsSaid, isTechnicalId, type ReasonCode } from '../questionChecks';
import { partsAtEnd } from '../questionParts';
import { GOOD_EN, GOOD_VI, TEA_EN, TEA_VI } from './questionFixtures';

const context = (upto = 0) => ({ steps: TEA_EN.slice(0, upto + 1), parts: partsAtEnd(TEA_EN, upto), language: 'en' as const });
const codes = (question: object, ctx = context()) => checkQuestion({ ...GOOD_EN, ...question } as typeof GOOD_EN, ctx).map(reason => reason.code);
const only = (code: ReasonCode, question: object, ctx = context()) => {
    const found = codes(question, ctx);
    assert.ok(found.includes(code), `expected ${code}, got ${found.join(', ') || 'no reason'}`);
};

describe('the parts of the board that can be tapped', () => {
    it('are every thing and written text at the end of the step, in the order they were made', () => {
        assert.deepEqual(
            partsAtEnd(TEA_EN, 0).map(part => [part.id, part.kind, part.name, part.step]),
            [['note', 'text', 'heat leaves through the surface', 1], ['wide', 'thing', 'wide cup', 1], ['narrow', 'thing', 'narrow cup', 1], ['lid', 'thing', 'cup with a lid', 1]]
        );
    });

    it('lose what a keep move sent away, and only then', () => {
        assert.deepEqual(partsAtEnd(TEA_EN, 1).map(part => part.id), ['note', 'wide', 'narrow']);
        assert.deepEqual(partsAtEnd(TEA_EN, 0).map(part => part.id), ['note', 'wide', 'narrow', 'lid']);
        // the last step by default
        assert.deepEqual(partsAtEnd(TEA_EN).map(part => part.id), ['note', 'wide', 'narrow']);
    });

    it('are told apart when two have one name, so that a part is never only "the box"', () => {
        const twins = partsAtEnd([{ name: 's', sentences: [{ say: 'a', moves: [{ type: 'place', id: 'a', shape: 'box', icon: '', name: 'Cell' }, { type: 'place', id: 'b', shape: 'box', icon: '', name: 'cell' }] }] }]);
        assert.deepEqual(twins.map(part => part.display), ['Cell (1 of 2)', 'cell (2 of 2)']);
    });

    it('shorten a long written text to a name a voice and a button can hold', () => {
        const long = 'word '.repeat(60).trim();
        const [part] = partsAtEnd([{ name: 's', sentences: [{ say: 'a', moves: [{ type: 'write', id: 'w', text: long, as: 'words' }] }] }]);
        assert.ok(part.name.length <= 90 && part.name.endsWith('…'));
    });

    it('use no move that names a thing as a part (connect, send, mark, compare, search)', () => {
        const parts = partsAtEnd([{ name: 's', sentences: [{ say: 'a', moves: [{ type: 'place', id: 'a', shape: 'box', icon: '', name: 'A' }] }, { say: 'b', moves: [{ type: 'connect', from: 'a', to: 'a', label: 'x', reads: 'y' }] }] }]);
        assert.deepEqual(parts.map(part => part.id), ['a']);
    });
});

describe('the checks of a question', () => {
    it('let a fair question through, in both languages', () => {
        assert.deepEqual(codes({}), []);
        assert.deepEqual(checkQuestion(GOOD_VI, { steps: TEA_VI, parts: partsAtEnd(TEA_VI), language: 'vi' }), []);
    });

    it('leave out an empty question, answer or reason', () => {
        only('empty-field', { ask: '  ' });
        only('empty-field', { why: '' });
        only('empty-field', { answer: '' });
    });

    it('need at least three parts on the board', () => {
        const two = partsAtEnd([{ name: 's', sentences: [{ say: 'a', moves: [{ type: 'place', id: 'wide', shape: 'box', icon: '', name: 'wide cup' }, { type: 'place', id: 'narrow', shape: 'box', icon: '', name: 'narrow cup' }] }] }]);
        only('too-few-parts', {}, { steps: TEA_EN.slice(0, 1), parts: two, language: 'en' });
    });

    it('need the answer to be a part that is on the board at the end of the step', () => {
        only('answer-not-on-board', { answer: 'nowhere' });
        // the lid cup was put aside in step 2, so it is no answer there
        only('answer-not-on-board', { answer: 'lid', help: { step: 1, sentence: 1 } }, context(1));
    });

    it('never say an id as if it were a name', () => {
        assert.equal(isTechnicalId('cell2'), true);
        assert.equal(isTechnicalId('red_cell'), true);
        assert.equal(isTechnicalId('stakeA'), true);
        assert.equal(isTechnicalId('plates'), false);
        const ctx = { ...context(), parts: [...partsAtEnd(TEA_EN, 0), { id: 'cell2', kind: 'thing' as const, name: 'cell', display: 'cell', step: 1 }] };
        assert.deepEqual(idsSaid('put it in cell2 or cell2b', ctx.parts), ['cell2']);
        only('names-an-id', { ask: 'Which cup is like cell2, the wide one?' }, ctx);
        only('names-an-id', { why: 'Because cell2 is bigger.' }, ctx);
    });

    it('need the question and the reason in the asked language', () => {
        only('wrong-language', { ask: GOOD_VI.ask, why: GOOD_VI.why });
    });

    it('need words that read aloud: no symbol, no list, no pointing at the screen', () => {
        only('not-spoken', { ask: 'Which cup is best -> wide or narrow?' });
        only('not-spoken', { why: 'As shown, the wide cup loses more.' });
        only('not-spoken', { ask: 'Which cup?\n1. wide' });
    });

    it('leave out a question that says the name of its answer', () => {
        only('names-the-answer', { ask: 'Which cup is wide cup enough to cool tea fastest in ten minutes?' });
        assert.ok(!codes({}).includes('names-the-answer'));
    });

    it('need the help to be a sentence that has been told, in this step or an earlier one', () => {
        only('help-not-told', { help: { step: 3, sentence: 1 } });
        only('help-not-told', { help: { step: 1, sentence: 9 } });
        only('help-not-told', { help: { step: 0, sentence: 1 } });
        only('help-not-told', { help: { step: 2, sentence: 1 } }, context(0));
        assert.ok(!codes({ help: { step: 1, sentence: 2 } }, context(1)).includes('help-not-told'));
    });

    it('leave out a help that is the reason word for word, or holds it whole', () => {
        const told = TEA_EN[0].sentences[1].say;
        only('help-is-the-answer', { why: told, help: { step: 1, sentence: 2 } });
        only('help-is-the-answer', { why: told.toUpperCase().replace('.', ''), help: { step: 1, sentence: 2 } });
        assert.ok(!codes({ help: { step: 1, sentence: 1 } }).includes('help-is-the-answer'));
    });

    it('report every reason at once, each with a code and a detail', () => {
        const reasons = checkQuestion({ ask: '', answer: 'nowhere', why: 'x', help: { step: 5, sentence: 1 } }, context());
        assert.ok(reasons.length >= 3);
        assert.ok(reasons.every(reason => reason.code && reason.detail));
    });
});
