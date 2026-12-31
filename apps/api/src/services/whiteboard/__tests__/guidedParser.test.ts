/* eslint-disable no-undef */
import { createGuidedParser, type GuidedParsed } from '../guidedParser';

const finalObject = {
    type: 'final',
    question: 'Điều gì xảy ra với nước khi nó đóng băng?',
    answerIdea: ['Nước nở ra khi đóng băng nên băng nhẹ hơn nước'],
    answerTitle: 'Nở ra, nhẹ hơn',
    at: '02:11',
    quote: 'nước nở ra khi đóng băng',
    better: 'board',
    needsScreen: false,
};
const stepObject = (id: string) => ({
    type: 'step',
    part: { id, title: 'Phân tử nước', note: 'xếp thành mạng', source: 'lesson', at: '01:40', quote: 'các phân tử nước xếp thành mạng lục giác' },
    links: [],
    explanation: 'Các phân tử nước xếp thành một mạng khi lạnh đi. Chữ "ế" và "ợ" ở đây có dấu.',
    quiz: {
        question: 'Vì sao mạng đó quan trọng?',
        choices: [
            { text: 'Nó chiếm nhiều chỗ hơn', right: true, why: 'Đúng.' },
            { text: 'Nó làm nước nóng lên', right: false, why: 'Không, nhiệt không tăng.' },
            { text: 'Nó làm nước bay hơi', right: false, why: 'Không, nước vẫn ở đó.' },
        ],
    },
});
const endObject = { type: 'end' };

const json = (value: unknown) => JSON.stringify(value);
const reply = [json(finalObject), json(stepObject('a')), json(stepObject('b')), json(endObject)].join('\n');

/** Feeds `chunks` and returns everything the parser yielded, in order, then what it says at the end. */
function run(chunks: string[]) {
    const parser = createGuidedParser();
    const items: GuidedParsed[] = chunks.flatMap(chunk => parser.push(chunk));
    return { items, ...parser.end() };
}

const kinds = (items: GuidedParsed[]) => items.map(item => (item.ok ? item.value.type : 'invalid'));

describe('a reply in one piece', () => {
    it('gives the final object, each step and the end, in order', () => {
        const { items, finished, cutOff } = run([reply]);
        expect(kinds(items)).toEqual(['final', 'step', 'step', 'end']);
        expect(finished).toBe(true);
        expect(cutOff).toBe(false);
    });
});

describe('a reply cut at any position', () => {
    it('gives the same objects wherever one cut falls, in Vietnamese as typed and as composed', () => {
        for (const form of ['NFC', 'NFD'] as const) {
            const text = reply.normalize(form);
            for (let cut = 0; cut <= text.length; cut++) {
                const { items, finished } = run([text.slice(0, cut), text.slice(cut)]);
                expect(kinds(items)).toEqual(['final', 'step', 'step', 'end']);
                expect(finished).toBe(true);
            }
        }
    });

    it('gives the same objects when every character arrives alone', () => {
        const { items } = run([...reply.normalize('NFD')]);
        expect(kinds(items)).toEqual(['final', 'step', 'step', 'end']);
        const step = items[1].ok && items[1].value.type === 'step' ? items[1].value : undefined;
        expect(step?.explanation).toBe(stepObject('a').explanation.normalize('NFD'));
    });

    it('gives an object as soon as its last character has arrived, not before', () => {
        const parser = createGuidedParser();
        const first = json(finalObject);
        expect(parser.push(first.slice(0, -1))).toEqual([]);
        expect(parser.push(first.slice(-1))).toHaveLength(1);
        const second = json(stepObject('a'));
        expect(parser.push(second.slice(0, 40))).toEqual([]);
        expect(parser.push(second.slice(40))).toHaveLength(1);
    });
});

describe('text around the objects', () => {
    it('ignores a code fence, a line before and pretty printing', () => {
        const pretty = ['Here is the session:', '```json', JSON.stringify(finalObject, null, 2), JSON.stringify(stepObject('a'), null, 2), JSON.stringify(endObject), '```'].join('\n');
        for (let cut = 0; cut <= pretty.length; cut += 7) {
            const { items } = run([pretty.slice(0, cut), pretty.slice(cut)]);
            expect(kinds(items)).toEqual(['final', 'step', 'end']);
        }
    });

    it('is not fooled by braces and quotes inside a string', () => {
        const tricky = { ...stepObject('a'), explanation: 'A set is written {1, 2} and a quote is \\" or "}" here.' };
        const { items } = run([json(tricky).slice(0, 77), json(tricky).slice(77), json(endObject)]);
        expect(kinds(items)).toEqual(['step', 'end']);
        expect(items[0].ok && items[0].value.type === 'step' && items[0].value.explanation).toBe(tricky.explanation);
    });

    it('ignores everything after the end object', () => {
        const { items, finished } = run([reply, '\n```\nHope this helps! {"type":"step","oops":true}']);
        expect(kinds(items)).toEqual(['final', 'step', 'step', 'end']);
        expect(finished).toBe(true);
    });

    it('ignores a pair of braces in the chatter that is not an object of the format', () => {
        const { items } = run(['I will write {the steps} now.\n', reply]);
        expect(kinds(items)).toEqual(['final', 'step', 'step', 'end']);
    });
});

describe('a reply that stops early', () => {
    it('keeps the finished steps and says the last one was cut off', () => {
        const text = [json(finalObject), json(stepObject('a')), json(stepObject('b'))].join('\n');
        const cut = text.slice(0, text.length - 30);
        const { items, finished, cutOff } = run([cut]);
        expect(kinds(items)).toEqual(['final', 'step']);
        expect(finished).toBe(false);
        expect(cutOff).toBe(true);
    });

    it('says it was not finished when the last object is whole but the end object never came', () => {
        const { items, finished, cutOff } = run([[json(finalObject), json(stepObject('a'))].join('\n')]);
        expect(kinds(items)).toEqual(['final', 'step']);
        expect(finished).toBe(false);
        expect(cutOff).toBe(false);
    });

    it('gives nothing for an empty reply', () => {
        const { items, finished } = run([]);
        expect(items).toEqual([]);
        expect(finished).toBe(false);
    });
});

describe('an object that is not what the format asks for', () => {
    it('is given as invalid with its problems, and the next object still comes', () => {
        const broken = { ...stepObject('a'), quiz: { question: 'q', choices: 'none' } };
        const { items } = run([json(finalObject), json(broken), json(stepObject('b')), json(endObject)]);
        expect(kinds(items)).toEqual(['final', 'invalid', 'step', 'end']);
        const invalid = items[1];
        expect(invalid.ok).toBe(false);
        expect(!invalid.ok && invalid.problems.join(' ')).toMatch(/quiz\.choices/);
    });

    it('is given as invalid when it is not JSON but says it is a step', () => {
        const { items } = run(['{"type":"step", "part": oops}', json(endObject)]);
        expect(kinds(items)).toEqual(['invalid', 'end']);
    });

    it('is given as invalid when its type is unknown', () => {
        const { items } = run(['{"type":"hint","text":"x"}', json(endObject)]);
        expect(kinds(items)).toEqual(['invalid', 'end']);
    });
});
