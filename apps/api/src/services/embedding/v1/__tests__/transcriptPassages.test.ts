import { transcriptPassages } from '../transcriptSentences';
import { chunkText } from '@/embedding/chunking';

/** #84: transcripts in passages the model reads whole, each with the time of the caption it starts in. */

/** Cuts at 8 "tokens", one per word plus two, as the model's tokenizer would at 128. */
const embedder = {
    chunk: async (texts: string[]) =>
        texts.map(text => chunkText(text, t => t.split(/\s+/).filter(Boolean).length + 2, 8)),
};

describe('transcriptPassages', () => {
    it('cuts a long sentence between captions and gives each passage its own time', async () => {
        const segments = [
            { text: 'one two three', startSecond: 10 },
            { text: 'four five\nsix', startSecond: 11 },
            { text: 'seven eight nine', startSecond: 12 },
            { text: 'ten eleven twelve.', startSecond: 13 },
        ];
        expect(await transcriptPassages(segments, embedder, 10, 100)).toEqual([
            { text: 'one two three four five six', start: 10 },
            { text: 'seven eight nine ten eleven twelve.', start: 12 },
        ]);
    });

    it('keeps sentences apart, and times a passage by the caption it starts in', async () => {
        const segments = [
            { text: 'Cây cần ánh sáng.', startSecond: 0 },
            { text: 'Trời mưa rất to. Sông đầy', startSecond: 30 },
            { text: 'nước và cá bơi.', startSecond: 31 },
        ];
        // the first caption is followed by a long pause, so it is a sentence of its own
        expect(await transcriptPassages(segments, embedder, 1.5, 3)).toEqual([
            { text: 'Cây cần ánh sáng.', start: 0 },
            { text: 'Trời mưa rất to.', start: 30 },
            { text: 'Sông đầy nước và cá bơi.', start: 30 },
        ]);
    });

    it('returns nothing for no captions', async () => {
        expect(await transcriptPassages([], embedder)).toEqual([]);
    });
});
