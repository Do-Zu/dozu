/* eslint-disable no-undef */
import { answerText, createAnswerParser, litPartIds, offersAnswer, parseAnswer, writeAnswerPart, type AnswerParserOptions, type AnswerPart } from '../answerMarks';

const video: AnswerParserOptions = { kind: 'video', partIds: ['driver', 'slot', 'exec'] };
const pdf: AnswerParserOptions = { kind: 'pdf', partIds: ['driver', 'slot', 'exec'] };

/** The parts of a reply that arrives in the given chunks, as the stream delivers it. */
function streamed(chunks: string[], options: AnswerParserOptions): AnswerPart[] {
    const parser = createAnswerParser(options);
    const parts = [...chunks.flatMap(chunk => parser.push(chunk)), ...parser.end()];
    return parts.reduce<AnswerPart[]>((merged, part) => {
        const last = merged[merged.length - 1];
        if (part.type === 'text' && last?.type === 'text') last.text += part.text;
        else merged.push({ ...part });
        return merged;
    }, []);
}

describe('marks in a board answer', () => {
    it('leaves plain text alone, in English and Vietnamese', () => {
        expect(parseAnswer('The Driver sends the tasks.', video)).toEqual([{ type: 'text', text: 'The Driver sends the tasks.' }]);
        expect(parseAnswer('Ngô Quyền đóng cọc dưới sông.', video)).toEqual([{ type: 'text', text: 'Ngô Quyền đóng cọc dưới sông.' }]);
    });

    describe('a place in the lesson', () => {
        it('reads a time in a video, with hours when there are some', () => {
            expect(parseAnswer('It asks for resources [12:24].', video)).toEqual([
                { type: 'text', text: 'It asks for resources ' },
                { type: 'time', seconds: 744, label: '12:24' },
                { type: 'text', text: '.' },
            ]);
            expect(parseAnswer('[1:02:03]', video)).toEqual([{ type: 'time', seconds: 3723, label: '1:02:03' }]);
        });

        it('reads several places in one mark, and a range as its first place', () => {
            expect(parseAnswer('[12:24, 13:02]', video)).toEqual([
                { type: 'time', seconds: 744, label: '12:24' },
                { type: 'time', seconds: 782, label: '13:02' },
            ]);
            expect(parseAnswer('[12:24-12:38]', video)).toEqual([{ type: 'time', seconds: 744, label: '12:24-12:38' }]);
        });

        it('reads a page in a PDF, however the lesson writes it', () => {
            expect(parseAnswer('See [p. 4].', pdf)).toEqual([
                { type: 'text', text: 'See ' },
                { type: 'page', page: 4, label: '4' },
                { type: 'text', text: '.' },
            ]);
            expect(parseAnswer('[trang 7]', pdf)).toEqual([{ type: 'page', page: 7, label: '7' }]);
        });

        it('leaves a place of the other kind of lesson as text', () => {
            expect(parseAnswer('[p. 4]', video)).toEqual([{ type: 'text', text: '[p. 4]' }]);
            expect(parseAnswer('[12:24]', pdf)).toEqual([{ type: 'text', text: '[12:24]' }]);
        });
    });

    describe('general knowledge', () => {
        it('reads [general] in any case, and never shows it as text', () => {
            expect(parseAnswer('[general] Insulin is a hormone.', video)).toEqual([
                { type: 'general' },
                { type: 'text', text: ' Insulin is a hormone.' },
            ]);
            expect(parseAnswer('[General]', video)).toEqual([{ type: 'general' }]);
        });
    });

    describe('a lit part', () => {
        it('lights the part it names, and is never shown as text', () => {
            expect(parseAnswer('The Driver [#driver] sends tasks to the Executors [#exec].', video)).toEqual([
                { type: 'text', text: 'The Driver ' },
                { type: 'light', partId: 'driver' },
                { type: 'text', text: 'sends tasks to the Executors ' },
                { type: 'light', partId: 'exec' },
                { type: 'text', text: '.' },
            ]);
        });

        it('drops a mark for a part the board does not have', () => {
            const parts = parseAnswer('The Driver [#ghost] sends tasks.', video);

            expect(parts).toEqual([{ type: 'text', text: 'The Driver sends tasks.' }]);
            expect(litPartIds(parts)).toEqual([]);
        });

        it('matches the id without caring about case', () => {
            expect(parseAnswer('[#Exec]', video)).toEqual([{ type: 'light', partId: 'exec' }]);
        });

        it('lists the lit parts in the order they are mentioned, once each', () => {
            expect(litPartIds(parseAnswer('[#exec] then [#driver] then [#exec] again', video))).toEqual(['exec', 'driver']);
        });
    });

    describe('anything else in brackets', () => {
        it('stays as text, as it does in the lesson chat', () => {
            expect(parseAnswer('The result [1] is a number [see note].', video)).toEqual([
                { type: 'text', text: 'The result [1] is a number [see note].' },
            ]);
        });

        it('does not take a bracket without its end, or across a line, for a mark', () => {
            expect(parseAnswer('a [ b\nc ] d', video)).toEqual([{ type: 'text', text: 'a [ b\nc ] d' }]);
            expect(parseAnswer(`x [${'y'.repeat(200)}`, video)).toEqual([{ type: 'text', text: `x [${'y'.repeat(200)}` }]);
        });
    });

    describe('a stream', () => {
        const reply = 'The Driver [#driver] asks [12:24] for resources. [general] A cluster is a group of machines [#ghost].';
        const expected = parseAnswer(reply, video);

        it('gives the same parts however the reply is cut into chunks', () => {
            expect(streamed([...reply], video)).toEqual(expected);
            expect(streamed([reply.slice(0, 12), reply.slice(12, 30), reply.slice(30)], video)).toEqual(expected);
            expect(streamed(['The Driver [', '#dri', 'ver] asks [12', ':24] for resources. [gen', 'eral] A cluster is a group of machines [#gh', 'ost].'], video)).toEqual(
                expected
            );
        });

        it('holds back a mark that is not finished, and sends the text before it at once', () => {
            const parser = createAnswerParser(video);

            expect(parser.push('The Driver [#dri')).toEqual([{ type: 'text', text: 'The Driver ' }]);
            expect(parser.push('ver] sends')).toEqual([
                { type: 'light', partId: 'driver' },
                { type: 'text', text: 'sends' },
            ]);
        });

        it('drops a half-written mark when the answer is stopped, and keeps other half-written text', () => {
            for (const half of ['[#sl', '[12:2', '[gen', '[p', '[']) {
                expect(streamed(['It is here ', half], video)).toEqual([{ type: 'text', text: 'It is here ' }]);
            }
            expect(streamed(['It is here [see'], video)).toEqual([{ type: 'text', text: 'It is here [see' }]);
        });

        it('gives up on a bracket that never closes, so the text is not held back for ever', () => {
            const parser = createAnswerParser(video);
            const parts = [...parser.push(`[${'a'.repeat(100)}`), ...parser.push(' and more text')];

            expect(answerText(parts)).toContain('and more text');
        });
    });

    describe('spaces', () => {
        it('closes the gap where a mark was removed', () => {
            expect(answerText(parseAnswer('the Executors [#exec] run the tasks', video))).toBe('the Executors run the tasks');
            expect(answerText(parseAnswer('the Executors [#ghost] run the tasks', video))).toBe('the Executors run the tasks');
        });
    });

    it('turns the parts back into the text a learner reads, without the marks', () => {
        const text = answerText(parseAnswer('[general] Executors are processes [#exec] that run tasks [12:24].', video));

        expect(text).toBe(' Executors are processes that run tasks .');
    });
});

describe('the show-answer mark', () => {
    it('is read, never shown as text, and closes the gap', () => {
        const parts = parseAnswer('You can press the button. [show-answer] It is on the board.', video);

        expect(offersAnswer(parts)).toBe(true);
        expect(answerText(parts)).toBe('You can press the button. It is on the board.');
        expect(offersAnswer(parseAnswer('No mark here.', video))).toBe(false);
    });

    it('is the same in any case, and a lookalike stays text', () => {
        expect(offersAnswer(parseAnswer('[Show-Answer]', video))).toBe(true);
        expect(parseAnswer('[show answer]', video)).toEqual([{ type: 'text', text: '[show answer]' }]);
    });
});

describe('every way a real stream can cut a reply', () => {
    const replies: Array<[string, AnswerParserOptions, string]> = [
        ['video', video, 'The Driver [#driver] first asks [12:24] for resources, [12:24, 13:02]. [general] A cluster is a group of machines [#ghost]. [show-answer] Done [#slot].'],
        ['pdf', pdf, 'Chữ [p. 4] and [trang 7] show [#exec]; [general] this is not in the lesson [p. 4-5]. [show-answer]'],
    ];

    it.each(replies)('gives the same parts for a %s reply cut at any one place, and one character at a time', (_name, options, reply) => {
        const expected = parseAnswer(reply, options);
        for (let cut = 0; cut <= reply.length; cut++) {
            expect(streamed([reply.slice(0, cut), reply.slice(cut)], options)).toEqual(expected);
        }
        expect(streamed([...reply], options)).toEqual(expected);
    });

    it.each(replies)('gives the same parts for a %s reply cut at any two places', (_name, options, reply) => {
        const expected = parseAnswer(reply, options);
        for (let a = 0; a <= reply.length; a += 3) {
            for (let b = a; b <= reply.length; b += 2) {
                expect(streamed([reply.slice(0, a), reply.slice(a, b), reply.slice(b)], options)).toEqual(expected);
            }
        }
    });

    it('never lets a board mark through in the text that is passed on, wherever the cut is', () => {
        const reply = replies[0][2];
        for (let cut = 0; cut <= reply.length; cut++) {
            const parser = createAnswerParser(video);
            const passed = [...parser.push(reply.slice(0, cut)), ...parser.push(reply.slice(cut)), ...parser.end()].map(writeAnswerPart).join('');
            expect(passed).not.toMatch(/\[#|show-answer/);
            expect(passed).toContain('[12:24]');
            expect(passed).toContain('[general]');
        }
    });

    it('writes a page back as [p. n] and a place as it was read', () => {
        expect(parseAnswer('x [trang 7] y [12:24-12:38]', { ...pdf }).map(writeAnswerPart).join('')).toBe('x [p. 7] y [12:24-12:38]');
        expect(parseAnswer('[12:24-12:38]', video).map(writeAnswerPart).join('')).toBe('[12:24-12:38]');
    });

    it('drops a half-written show-answer when the answer is stopped', () => {
        for (const half of ['[show', '[show-ans', '[s']) expect(streamed(['Press it ', half], video)).toEqual([{ type: 'text', text: 'Press it ' }]);
    });
});

