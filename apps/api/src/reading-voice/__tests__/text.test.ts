import { chunkText, MAX_CHUNK_CHARS, planSpeech, prepareForModel, speechWeights, spokenWords } from '../text';

describe('preparing text for the model', () => {
    it('wraps the text in the tags of its language and ends it with a full stop', () => {
        expect(prepareForModel('Hello world', 'en')).toBe('<en>Hello world.</en>');
        expect(prepareForModel('Xin chào', 'vi')).toBe('<vi>Xin chào.</vi>'.normalize('NFKD'));
    });

    it('keeps the punctuation that ends a sentence', () => {
        expect(prepareForModel('Why does it work?', 'en')).toBe('<en>Why does it work?</en>');
        expect(prepareForModel('Look out!', 'en')).toBe('<en>Look out!</en>');
    });

    it('collapses white space and closes the gap before punctuation', () => {
        expect(prepareForModel('  one \n two\t three , four .', 'en')).toBe('<en>one two three, four.</en>');
    });

    it('removes emojis and marks the model cannot say, and turns dashes and quotes into plain ones', () => {
        expect(prepareForModel('Nice \u{1F600} work \u2665 [done] \u201Cquoted\u201D \u2014 fine', 'en')).toBe('<en>Nice work done "quoted" - fine.</en>');
    });

    it('says @ and the short Latin expressions in words', () => {
        expect(prepareForModel('mail me @ home, e.g., now', 'en')).toBe('<en>mail me at home, for example, now.</en>');
        expect(prepareForModel('that is, i.e., it', 'en')).toBe('<en>that is, that is, it.</en>');
    });

    it('reads the accents of Vietnamese as separate marks, as the model was trained', () => {
        expect(prepareForModel('Việt', 'vi')).toBe('<vi>Việt.</vi>'.normalize('NFKD'));
        expect(prepareForModel('Việt', 'vi')).not.toBe('<vi>Việt.</vi>');
    });
});

describe('the words as they are said', () => {
    it('gives one entry for each word of the text, numbers spelled out', () => {
        expect(spokenWords('In 2024, 35 students', 'en')).toEqual(['In', 'twenty twenty four,', 'thirty five', 'students']);
        expect(spokenWords('  a\n\nb   c  ', 'en')).toEqual(['a', 'b', 'c']);
        expect(spokenWords('   ', 'en')).toEqual([]);
    });
});

describe('the weight of each word', () => {
    it('counts the letters and digits said for every word, as many as the text has words', () => {
        expect(speechWeights('Cat sat', 'en')).toEqual([3, 3]);
        expect(speechWeights('Năm 2024 rất nóng', 'vi')).toEqual([3, 26, 3, 4]);
    });

    it('counts what a number is spelled as, not its digits', () => {
        // hai nghìn không trăm hai mươi tư
        expect(speechWeights('2024', 'vi')).toEqual([26]);
        // thirty five
        expect(speechWeights('35', 'en')).toEqual([10]);
        // twelve percent
        expect(speechWeights('12%', 'en')).toEqual([13]);
    });

    it('does not count accents, punctuation or hyphens', () => {
        expect(speechWeights('Việt, (Nam)! vắc-xin', 'vi')).toEqual([4, 3, 6]);
    });

    it('is at least 1 for a word that is not said, such as a dash or an emoji', () => {
        expect(speechWeights('a - \u{1F600} b', 'en')).toEqual([1, 1, 1, 1]);
    });

    it('splits words like the request does: by any white space', () => {
        const text = 'one  two\nthree\t four';
        expect(speechWeights(text, 'en')).toHaveLength(text.match(/\S+/g)!.length);
    });
});

describe('splitting long text', () => {
    const words = (chunks: string[]) => chunks.join(' ').split(/\s+/).filter(Boolean);

    it('leaves short text as one piece', () => {
        expect(chunkText('One short sentence. And another.')).toEqual(['One short sentence. And another.']);
    });

    it('cuts at the end of a sentence and packs sentences up to the limit', () => {
        const sentence = 'This sentence has exactly forty-nine letters in it.';
        const text = Array(12).fill(sentence).join(' ');
        const chunks = chunkText(text);
        expect(chunks.length).toBeGreaterThan(1);
        for (const chunk of chunks) {
            expect(chunk.length).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
            expect(chunk.endsWith('.')).toBe(true);
        }
        expect(words(chunks)).toEqual(words([text]));
    });

    it('does not end a sentence after an abbreviation', () => {
        const filler = 'word '.repeat(52).trim() + '.';
        const chunks = chunkText(`${filler} Dr. Smith said so. ${filler}`);
        expect(chunks.some(c => c.includes('Dr. Smith said so.'))).toBe(true);
        expect(chunks.every(c => !c.endsWith('Dr.'))).toBe(true);
    });

    it('cuts one long sentence at a comma', () => {
        const clause = 'a clause of about thirty letters';
        const text = `${Array(12).fill(clause).join(', ')}.`;
        const chunks = chunkText(text);
        expect(chunks.length).toBeGreaterThan(1);
        for (const chunk of chunks.slice(0, -1)) expect(chunk.endsWith(',')).toBe(true);
        for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
        expect(words(chunks)).toEqual(words([text]));
    });

    it('cuts at a space when there is no comma, and in the middle of a word only as a last resort', () => {
        const text = Array(120).fill('spaces').join(' ');
        const chunks = chunkText(text);
        for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
        expect(words(chunks)).toEqual(words([text]));

        const glued = 'x'.repeat(700);
        const pieces = chunkText(glued);
        expect(pieces.map(p => p.length)).toEqual([300, 300, 100]);
    });

    it('never returns an empty piece', () => {
        expect(chunkText('')).toEqual([]);
        expect(chunkText('   ')).toEqual([]);
    });
});

describe('the plan for a request', () => {
    it('has the prepared pieces and the weights together', () => {
        const plan = planSpeech('In 2024, it rained.', 'en');
        expect(plan.chunks).toEqual(['<en>In twenty twenty four, it rained.</en>']);
        expect(plan.weights).toEqual([2, 16, 2, 6]);
    });

    it('prepares every piece with its own tags and ending', () => {
        const second = `${'last '.repeat(30).trim()}`;
        const { chunks } = planSpeech(`${'word '.repeat(40).trim()}. ${second}`, 'vi');
        expect(chunks).toEqual([`<vi>${'word '.repeat(40).trim()}.</vi>`, `<vi>${second}.</vi>`]);
    });

    it('speaks text made only of what the model drops as nothing', () => {
        expect(planSpeech('\u{1F600}', 'en').chunks).toEqual([]);
    });
});
