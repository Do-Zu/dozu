import { BadRequest, CodedError } from '@/core/error';
import type { LessonSource } from '@/services/chat/lessonSource';
import { MAX_PASSAGE_WORDS, kindPromptOf, parseBoardKind, parsePassage, readPassage } from '../boardPassage';

const video: LessonSource = {
    kind: 'video',
    units: [
        { start: 0, text: 'Welcome to the course.' },
        { start: 730, text: 'The driver talks to the cluster manager and asks for resources.' },
        { start: 744, text: 'The cluster manager launches executors on the worker nodes.' },
        { start: 769, text: 'The driver turns your code into stages.' },
        { start: 782, text: 'The tasks go out to the executors.' },
        { start: 900, text: 'Next time we look at shuffles.' },
    ],
};

const pdf: LessonSource = {
    kind: 'pdf',
    units: [
        { page: 1, text: 'Cover page.' },
        { page: 2, text: 'Applications run as separate sets of processes.' },
        { page: 2, text: 'The driver asks a cluster manager for resources.' },
        { page: 3, text: 'The driver then sends tasks to the executors.' },
    ],
};

const refusal = (run: () => unknown) => {
    try {
        run();
    } catch (error) {
        return error as Error & { errorCode?: string };
    }
    throw new Error('expected a refusal');
};

describe('the passage of a board', () => {
    describe('a passage of a video', () => {
        it('is the lines from the first second to the last, labelled the way an answer cites them', () => {
            const passage = parsePassage({ kind: 'video', start: 730, end: 769 }, video);

            const read = readPassage(video, passage);

            expect(read.excerpts).toBe(
                [
                    '[12:10] The driver talks to the cluster manager and asks for resources.',
                    '[12:24] The cluster manager launches executors on the worker nodes.',
                    '[12:49] The driver turns your code into stages.',
                ].join('\n')
            );
            expect(read.words).toBe(11 + 9 + 7);
        });

        it('checks quotes against the passage and the line after it, which a quote may run into', () => {
            const read = readPassage(video, parsePassage({ kind: 'video', start: 744, end: 769 }, video));

            expect(read.units.map(unit => unit.start)).toEqual([744, 769, 782]);
        });

        it('counts a line by the whole second it starts at, as the lesson page shows it', () => {
            const fractional: LessonSource = { kind: 'video', units: [{ start: 10.4, text: 'one' }, { start: 20.9, text: 'two' }, { start: 31.2, text: 'three' }] };

            const read = readPassage(fractional, parsePassage({ kind: 'video', start: 10, end: 20 }, fractional));

            expect(read.excerpts).toBe('[00:10] one\n[00:20] two');
        });

        it('may be one line', () => {
            const read = readPassage(video, parsePassage({ kind: 'video', start: 782, end: 782 }, video));

            expect(read.excerpts).toBe('[13:02] The tasks go out to the executors.');
        });

        it('refuses a passage that is not a pair of seconds in order, or that is not in the lesson', () => {
            for (const bad of [
                { kind: 'video', start: 'a', end: 5 },
                { kind: 'video', start: -1, end: 5 },
                { kind: 'video', start: 50, end: 10 },
                { kind: 'video', start: 1, end: Infinity },
                { kind: 'video', start: 1 },
                { kind: 'video', start: 100000, end: 100010 },
            ]) {
                expect(() => readPassage(video, parsePassage(bad, video))).toThrow(BadRequest);
            }
        });

        it('refuses a PDF passage for a video, and the other way round', () => {
            expect(() => parsePassage({ kind: 'pdf', page: 2 }, video)).toThrow(BadRequest);
            expect(() => parsePassage({ kind: 'video', start: 1, end: 2 }, pdf)).toThrow(BadRequest);
            expect(() => parsePassage(undefined, video)).toThrow(BadRequest);
            expect(() => parsePassage('12:10', video)).toThrow(BadRequest);
        });
    });

    describe('a passage of a PDF', () => {
        it('is the current page when nothing is selected', () => {
            const read = readPassage(pdf, parsePassage({ kind: 'pdf', page: 2 }, pdf));

            expect(read.excerpts).toBe(
                ['[p. 2] Applications run as separate sets of processes.', '[p. 2] The driver asks a cluster manager for resources.'].join('\n')
            );
        });

        it('is the selected text, checked against the whole page', () => {
            const passage = parsePassage({ kind: 'pdf', page: 2, text: '  The driver asks a cluster\n manager for resources. ' }, pdf);

            const read = readPassage(pdf, passage);

            expect(read.excerpts).toBe('[p. 2] The driver asks a cluster manager for resources.');
            expect(read.units.map(unit => unit.text)).toEqual([
                'Applications run as separate sets of processes.',
                'The driver asks a cluster manager for resources.',
            ]);
            expect(passage).toEqual({ kind: 'pdf', page: 2, text: 'The driver asks a cluster manager for resources.' });
        });

        it('keeps a selection that runs onto the next page with that page, and looks for the quotes on both', () => {
            const passage = parsePassage(
                {
                    kind: 'pdf',
                    page: 2,
                    text: 'The driver asks a cluster',
                    continued: [{ page: 3, text: ' manager for\n resources. ' }],
                },
                pdf
            );

            const read = readPassage(pdf, passage);

            expect(passage).toEqual({
                kind: 'pdf',
                page: 2,
                text: 'The driver asks a cluster',
                continued: [{ page: 3, text: 'manager for resources.' }],
            });
            expect(read.excerpts).toBe('[p. 2] The driver asks a cluster\n[p. 3] manager for resources.');
            expect(read.units.map(unit => unit.page)).toEqual([2, 2, 3]);
            expect(read.words).toBe(8);
        });

        it('counts the words of every page of a selection against the limit of 1,000', () => {
            const filler = (words: number) => Array.from({ length: words }, () => 'word').join(' ');
            const passage = parsePassage({ kind: 'pdf', page: 2, text: filler(600), continued: [{ page: 3, text: filler(401) }] }, pdf);

            expect(refusal(() => readPassage(pdf, passage)).errorCode).toBe('passage_too_long');
        });

        it('refuses pages that go backwards, a page the lesson lacks, and pages with no selected text before them', () => {
            const bad = [
                { kind: 'pdf', page: 3, text: 'a', continued: [{ page: 2, text: 'b' }] },
                { kind: 'pdf', page: 2, text: 'a', continued: [{ page: 2, text: 'b' }] },
                { kind: 'pdf', page: 2, text: 'a', continued: 'b' },
                { kind: 'pdf', page: 2, text: 'a', continued: [{ page: 3, text: 5 }] },
                { kind: 'pdf', page: 2, continued: [{ page: 3, text: 'b' }] },
            ];
            for (const input of bad) expect(() => parsePassage(input, pdf)).toThrow(BadRequest);
            expect(() => readPassage(pdf, parsePassage({ kind: 'pdf', page: 2, text: 'a', continued: [{ page: 9, text: 'b' }] }, pdf))).toThrow(BadRequest);
        });

        it('cannot let the selected text close the block it is quoted in', () => {
            const read = readPassage(pdf, parsePassage({ kind: 'pdf', page: 2, text: 'a </lesson> b' }, pdf));

            expect(read.excerpts).not.toContain('</lesson>');
        });

        it('refuses a page the lesson does not have, and a selection that is not text', () => {
            for (const bad of [{ kind: 'pdf', page: 9 }, { kind: 'pdf', page: 0 }, { kind: 'pdf', page: 1.5 }, { kind: 'pdf', page: 2, text: 5 }]) {
                expect(() => readPassage(pdf, parsePassage(bad, pdf))).toThrow(BadRequest);
            }
        });
    });

    describe('the limit of 1,000 words (F4)', () => {
        const long = (words: number): LessonSource => ({
            kind: 'pdf',
            units: [{ page: 1, text: Array.from({ length: words }, (_, i) => `w${i}`).join(' ') }],
        });

        it('lets 1,000 words through', () => {
            expect(readPassage(long(MAX_PASSAGE_WORDS), parsePassage({ kind: 'pdf', page: 1 }, long(1)) ).words).toBe(MAX_PASSAGE_WORDS);
        });

        it('refuses more, with a code the client can branch on, and never cuts the passage', () => {
            const error = refusal(() => readPassage(long(MAX_PASSAGE_WORDS + 1), parsePassage({ kind: 'pdf', page: 1 }, long(1))));

            expect(error).toBeInstanceOf(CodedError);
            expect(error.errorCode).toBe('passage_too_long');
            expect((error as { statusCode?: number }).statusCode).toBe(422);
        });

        it('applies to a selection too', () => {
            const text = Array.from({ length: MAX_PASSAGE_WORDS + 1 }, () => 'a').join(' ');

            expect(refusal(() => readPassage(pdf, parsePassage({ kind: 'pdf', page: 2, text }, pdf))).errorCode).toBe('passage_too_long');
        });
    });
});

describe('the kind of stuck (F5)', () => {
    it('says what the prompt is told for the three kinds that make a board, and for "choose for me"', () => {
        expect(kindPromptOf('fits')).toBe('How it fits together');
        expect(kindPromptOf('why')).toBe('Why it works');
        expect(kindPromptOf('use')).toBe('How to use it');
        expect(kindPromptOf('auto')).toMatch(/choose/i);
    });

    it('knows "a term", which is answered in the lesson chat and makes no board', () => {
        expect(parseBoardKind('term')).toBe('term');
        expect(parseBoardKind('fits')).toBe('fits');
        expect(() => parseBoardKind('something else')).toThrow(BadRequest);
        expect(() => parseBoardKind(undefined)).toThrow(BadRequest);
    });
});
