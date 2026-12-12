import { chunkText, type TextChunk } from '../chunking';
import { tokenCount, tokenIds } from '../encoding';
import { loadTokenizer } from '../engine';
import { EMBEDDING_MODEL } from '../model';
import { describeWithModel, modelDir } from './withModel';

/** #84: passages of at most 128 tokens, counted with the model's own tokenizer. */

const squeeze = (text: string) => text.replace(/\s+/g, '');
/** One token per word, plus the two special tokens. */
const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length + 2;

describe('where passages are cut', () => {
    const texts = (chunks: TextChunk[]) => chunks.map(c => c.text);

    it('keeps a text that fits in one passage, and returns none for a blank one', () => {
        expect(chunkText('  One two three.  ', countWords, 10)).toEqual([{ text: 'One two three.', start: 2 }]);
        expect(chunkText(' \n\t ', countWords, 10)).toEqual([]);
        expect(chunkText('', countWords, 10)).toEqual([]);
    });

    it('packs whole sentences, even across line breaks', () => {
        const text = 'Alpha beta gamma\ndelta. Epsilon zeta.\nEta theta iota kappa. Lambda.';
        expect(texts(chunkText(text, countWords, 8))).toEqual([
            'Alpha beta gamma\ndelta. Epsilon zeta.',
            'Eta theta iota kappa. Lambda.',
        ]);
    });

    it('cuts a sentence that is too long between lines, then between words', () => {
        const lines = 'one two three\nfour five six\nseven eight nine';
        expect(texts(chunkText(lines, countWords, 5))).toEqual(['one two three', 'four five six', 'seven eight nine']);
        expect(texts(chunkText('one two three four five six seven', countWords, 5))).toEqual([
            'one two three',
            'four five six',
            'seven',
        ]);
    });

    it('cuts a run without spaces between characters', () => {
        const count = (text: string) => [...text].length + 2;
        expect(texts(chunkText('abcdefghij', count, 6))).toEqual(['abcd', 'efgh', 'ij']);
        // a combining mark and an emoji of several code points stay whole
        expect(texts(chunkText('ab👨‍👩‍👧', count, 7))).toEqual(['ab', '👨‍👩‍👧']);
    });

    it('splits after a CJK full stop, which has no space after it', () => {
        const count = (text: string) => [...text].length + 2;
        expect(texts(chunkText('植物很高。天气很好。', count, 8))).toEqual(['植物很高。', '天气很好。']);
    });

    it('says where each passage starts', () => {
        const text = 'Alpha beta.  Gamma delta.\n\nEpsilon zeta.';
        for (const chunk of chunkText(text, countWords, 4))
            expect(text.slice(chunk.start, chunk.start + chunk.text.length)).toBe(chunk.text);
        expect(chunkText(text, countWords, 4).map(c => c.start)).toEqual([0, 13, 27]);
    });
});

describeWithModel("with the model's tokenizer", () => {
    let count: (text: string) => number;
    let ids: (text: string) => number[];
    beforeAll(() => {
        const tokenizer = loadTokenizer(modelDir);
        count = text => tokenCount(tokenizer, text);
        ids = text => tokenIds(tokenizer, text, 10_000);
    });

    const samples: Record<string, string> = {
        english: Array.from(
            { length: 60 },
            (_, i) => `Sentence number ${i} explains how the mitochondria of a cell turn glucose into usable energy.`
        ).join(' '),
        vietnamese: Array.from(
            { length: 60 },
            (_, i) => `Câu thứ ${i} giải thích cách ty thể của tế bào biến đường thành năng lượng.`
        ).join('\n'),
        unpunctuated: 'ánh sáng mặt trời giúp cây tạo ra thức ăn và khí oxy cho mọi sinh vật '.repeat(60),
        chinese: '植物利用阳光制造食物并释放氧气'.repeat(60),
        japanese: '光合成は植物が光を使って糖を作る反応です。'.repeat(40),
        noSpaces: 'abcdefghijklmnopqrstuvwxyz0123456789'.repeat(60),
        url: `https://example.com/${'path-segment/'.repeat(200)}`,
    };

    it.each(Object.entries(samples))(
        'cuts %s text into passages of at most 128 tokens with nothing lost',
        (_, text) => {
            const chunks = chunkText(text, count, EMBEDDING_MODEL.maxTokens);

            expect(chunks.length).toBeGreaterThan(1);
            for (const chunk of chunks) expect(count(chunk.text)).toBeLessThanOrEqual(EMBEDDING_MODEL.maxTokens);
            expect(squeeze(chunks.map(c => c.text).join(''))).toBe(squeeze(text.normalize('NFC')));
            // passages are filled, not left short
            const tokens = chunks.reduce((sum, c) => sum + count(c.text), 0);
            expect(tokens / chunks.length).toBeGreaterThan(64);
        }
    );

    it('gives the same passages for decomposed (NFD) Vietnamese', () => {
        expect(chunkText(samples.vietnamese.normalize('NFD'), count, 128)).toEqual(
            chunkText(samples.vietnamese, count, 128)
        );
    });

    it('reads a newline as a space, so captions can be joined by either', () => {
        const captions = [
            'so today we talk',
            'about photosynthesis.',
            'Cây cần ánh sáng',
            'mặt trời để sống',
            '植物很高',
            'ok?',
        ];
        expect(ids(captions.join('\n'))).toEqual(ids(captions.join(' ')));
    });
});
