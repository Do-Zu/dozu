import assert from 'node:assert/strict';
import { createExplainParser } from '../parser';

const plan = { type: 'plan', title: 'Tank é 🙂', better: 'board', steps: [{ name: 'One', board: 'a tank' }, { name: 'Two', board: 'a tap' }], reason: { say: 'r', step: 1 }, introduce: [{ word: 'tank', is: 'a big box', step: 1 }], ending: { case: 'c', differs: 'd' }, pictures: [] };
const step = {
    type: 'step',
    name: 'One',
    sentences: [{ say: 'A "quoted" {brace} \\ word.', source: 'added', at: '', quote: '', move: { type: 'place', id: 'a', shape: 'box', icon: '', name: 'Tank' } }],
};
const final = { type: 'final', question: 'Why?', answer: 'Because.', at: '01:20', quote: 'the water runs' };
const TEXT = [plan, step, final, { type: 'end' }].map(item => JSON.stringify(item)).join('\n');

const types = (items: Array<{ ok: boolean; value?: { type: string } }>) => items.map(item => (item.ok ? item.value!.type : 'bad'));

describe('explain parser', () => {
    it('reads every object of a reply', () => {
        const items = createExplainParser().push(TEXT);
        assert.deepEqual(types(items), ['plan', 'step', 'final', 'end']);
    });

    it('gives the same objects wherever the text is cut', () => {
        const whole = JSON.stringify(createExplainParser().push(TEXT));
        for (let cut = 0; cut <= TEXT.length; cut++) {
            const parser = createExplainParser();
            const items = [...parser.push(TEXT.slice(0, cut)), ...parser.push(TEXT.slice(cut))];
            assert.equal(JSON.stringify(items), whole, `cut at ${cut}`);
        }
    });

    it('gives the same objects when the text arrives one character at a time', () => {
        const parser = createExplainParser();
        const items = [...TEXT].flatMap(char => parser.push(char));
        assert.deepEqual(types(items), ['plan', 'step', 'final', 'end']);
    });

    it('gives each object as soon as its last character arrives, and not before', () => {
        const parser = createExplainParser();
        for (const [index, line] of TEXT.split('\n').entries()) {
            assert.equal(parser.push(line.slice(0, -1)).length, 0, `object ${index} is not complete before its closing brace`);
            assert.equal(parser.push(line.slice(-1)).length, 1, `object ${index} comes with its closing brace`);
            parser.push('\n');
        }
    });

    it('skips code fences and chatter between objects', () => {
        const text = `Sure! Here it is:\n\`\`\`json\n${JSON.stringify(plan)}\n\`\`\`\nand then\n${JSON.stringify({ type: 'end' })}`;
        assert.deepEqual(types(createExplainParser().push(text)), ['plan', 'end']);
    });

    it('stops reading at the end object', () => {
        const parser = createExplainParser();
        const items = parser.push(`${JSON.stringify({ type: 'end' })}${JSON.stringify(plan)}`);
        assert.deepEqual(types(items), ['end']);
        assert.deepEqual(parser.end(), { finished: true, cutOff: false });
    });

    it('says what is wrong with an object of the wrong shape, and with one that is not JSON', () => {
        const wrong = createExplainParser().push('{"type":"step","name":"One","sentences":[{"say":"x"}]}');
        assert.equal(wrong[0].ok, false);
        if (!wrong[0].ok) assert.ok(wrong[0].problems.some(problem => problem.startsWith('sentences.0')), wrong[0].problems.join('|'));
        const broken = createExplainParser().push('{"type":"plan","title":"x",}');
        assert.equal(broken[0].ok, false);
        assert.deepEqual(createExplainParser().push('{ not an object }'), []);
    });

    it('knows when the text stopped inside an object', () => {
        const parser = createExplainParser();
        parser.push(TEXT.slice(0, TEXT.length - 30));
        assert.deepEqual(parser.end(), { finished: false, cutOff: true });
    });

    it('reads a plan with its reason, its introductions, its ending and its pictures; null or missing lists are empty', () => {
        const [item] = createExplainParser().push(JSON.stringify(plan));
        assert.ok(item.ok && item.value.type === 'plan');
        if (item.ok && item.value.type === 'plan') {
            assert.deepEqual(item.value.steps, [{ name: 'One', board: 'a tank' }, { name: 'Two', board: 'a tap' }]);
            assert.deepEqual(item.value.introduce, [{ word: 'tank', is: 'a big box', step: 1 }]);
            assert.deepEqual(item.value.ending, { case: 'c', differs: 'd' });
        }
        const [bare] = createExplainParser().push('{"type":"plan","title":"t","steps":[{"name":"A"}],"introduce":null,"pictures":null}');
        assert.ok(bare.ok && bare.value.type === 'plan');
        if (bare.ok && bare.value.type === 'plan') assert.deepEqual([bare.value.introduce, bare.value.pictures, bare.value.steps[0].board, bare.value.better], [[], [], '', 'board']);
    });

    it('reads a step name written as a plain string in a plan as wrong, not as chatter', () => {
        const [item] = createExplainParser().push('{"type":"plan","title":"t","steps":["A","B"],"better":"board"}');
        assert.equal(item.ok, false);
    });

    it('reads a picture inside its move, and a picture move without its request as wrong', () => {
        const move = (extra: string) => `{"type":"step","name":"A","sentences":[{"say":"s","source":"added","at":"","quote":"","move":{"type":"picture","of":"a"${extra}}}]}`;
        const [good] = createExplainParser().push(move(',"words":["a","b"],"shows":"x","kind":"photo"'));
        assert.ok(good.ok && good.value.type === 'step');
        if (good.ok && good.value.type === 'step') assert.deepEqual(good.value.sentences[0].move, { type: 'picture', of: 'a', words: ['a', 'b'], shows: 'x', kind: 'photo' });
        const [bad] = createExplainParser().push(move(''));
        assert.equal(bad.ok, false);
    });

    it('reads null for an empty optional field', () => {
        const [item] = createExplainParser().push('{"type":"step","name":"A","picture":null,"sentences":[{"say":"s","source":"lesson","at":null,"quote":null,"move":{"type":"search","through":["a","b"],"found":null}}]}');
        assert.ok(item.ok && item.value.type === 'step');
        if (item.ok && item.value.type === 'step') {
            assert.equal(item.value.sentences[0].at, '');
            assert.equal(item.value.sentences[0].move.type === 'search' && item.value.sentences[0].move.found, '');
        }
    });

    it('reads every one of the nine moves', () => {
        const moves = [
            { type: 'place', id: 'a', shape: 'icon', icon: 'cloud', name: 'A' },
            { type: 'place', id: 'b', shape: 'hexagon', icon: '', name: 'B' },
            { type: 'connect', from: 'a', to: 'b', label: 'l', reads: 'a leads to b' },
            { type: 'send', from: 'a', to: 'b', what: 'w' },
            { type: 'search', through: ['a', 'b'], found: 'a' },
            { type: 'keep', stay: ['a'], go: ['b'] },
            { type: 'compare', a: 'a', b: 'b', on: 'o', aShows: 'x', bShows: 'y' },
            { type: 'write', id: 'w', text: 't', as: 'formula' },
            { type: 'mark', id: 'w', words: 't' },
            { type: 'picture', of: 'a', words: ['a', 'b'], shows: 'x', kind: 'map' },
        ];
        const text = JSON.stringify({ type: 'step', name: 'N', sentences: moves.map(move => ({ say: 's', source: 'added', move })) });
        const [item] = createExplainParser().push(text);
        assert.ok(item.ok);
        if (item.ok && item.value.type === 'step') assert.deepEqual(item.value.sentences.map(sentence => sentence.move.type), moves.map(move => move.type));
    });

    it('rejects a tenth move', () => {
        const [item] = createExplainParser().push('{"type":"step","name":"N","sentences":[{"say":"s","source":"added","move":{"type":"dance"}}]}');
        assert.equal(item.ok, false);
    });

});
