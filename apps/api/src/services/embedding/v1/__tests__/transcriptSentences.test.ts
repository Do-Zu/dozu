import { transcriptSentences } from '../transcriptSentences';

// Expected values are the output of services/embedding's clean_segments + merge_segments for the same input.
const segments = [
    { text: 'so today we talk', startSecond: 0.0, startMs: 0 },
    { text: 'about photosynthesis.', startSecond: 1.2, startMs: 1200 },
    { text: '  ', startSecond: 2.0, startMs: 2000 },
    { text: 'Plants need light', startSecond: 3.4, startMs: 3400 },
    { text: 'ok?', startSecond: 4.0, startMs: 4000 },
    { text: 'Cây cần ánh sáng mặt trời để sống.', startSecond: 4.5, startMs: 4500 },
    { text: 'after a long pause', startSecond: 20.0005, startMs: 20000 },
    { text: 'only ms here', startMs: 25125 },
    { text: 'the end!', startSecond: 26.0 },
];

describe('transcriptSentences (port of the Python YouTube pipeline)', () => {
    it('merges captions like the Python service with max_gap 1.5, min_length 5', () => {
        expect(transcriptSentences(segments, 1.5, 5)).toEqual([
            { start: 0.0, startMs: 0, text: 'so today we talk about photosynthesis.', end: 2.0, endMs: 2000 },
            { start: 3.4, startMs: 3400, text: 'Plants need light ok? Cây cần ánh sáng mặt trời để sống.', end: 7.7, endMs: 7700 },
            { start: 20.0005, startMs: 20000, text: 'after a long pause', end: 21.6005, endMs: 21600 },
            { start: 25.125, startMs: 25125, text: 'only ms here the end!', end: 26.8, endMs: 26800 },
        ]);
    });

    it('merges captions like the Python service with max_gap 10, min_length 3', () => {
        expect(transcriptSentences(segments, 10, 3)).toEqual([
            { start: 0.0, startMs: 0, text: 'so today we talk about photosynthesis.', end: 2.0, endMs: 2000 },
            { start: 3.4, startMs: 3400, text: 'Plants need light ok?', end: 4.4, endMs: 4400 },
            { start: 4.5, startMs: 4500, text: 'Cây cần ánh sáng mặt trời để sống.', end: 7.7, endMs: 7700 },
            { start: 20.0005, startMs: 20000, text: 'after a long pause only ms here the end!', end: 26.8, endMs: 26800 },
        ]);
    });

    it('returns nothing for no captions', () => {
        expect(transcriptSentences([])).toEqual([]);
        expect(transcriptSentences([{ text: ' ', startSecond: 1 }])).toEqual([]);
    });
});
