import { describe, expect, it } from 'vitest';
import { parseChatMarkdown, parseInline } from '../chatMarkdown.utils';

describe('parseInline', () => {
    it('turns video times into chips that know their second', () => {
        expect(parseInline('Stress [03:28] and [1:02:03, 04:10-05:00].', 'video')).toEqual([
            { type: 'text', text: 'Stress ' },
            { type: 'time', seconds: 208, label: '03:28' },
            { type: 'text', text: ' and ' },
            { type: 'time', seconds: 3723, label: '1:02:03' },
            { type: 'time', seconds: 250, label: '04:10-05:00' },
            { type: 'text', text: '.' },
        ]);
    });

    it('turns PDF pages into chips', () => {
        expect(parseInline('[p. 4] [pp. 6-7, p. 9]', 'pdf')).toEqual([
            { type: 'page', page: 4, label: '4' },
            { type: 'text', text: ' ' },
            { type: 'page', page: 6, label: '6-7' },
            { type: 'page', page: 9, label: '9' },
        ]);
    });

    it('leaves other brackets as they are', () => {
        expect(parseInline('a list[0] and [1, 2] and [note]', 'video')).toEqual([
            { type: 'text', text: 'a list[0] and [1, 2] and [note]' },
        ]);
        expect(parseInline('[03:28]', 'pdf')).toEqual([{ type: 'text', text: '[03:28]' }]);
    });

    it('reads bold, italic and code, with a citation inside bold', () => {
        expect(parseInline('**caps [00:05]** *very* `x*y`', 'video')).toEqual([
            {
                type: 'bold',
                children: [
                    { type: 'text', text: 'caps ' },
                    { type: 'time', seconds: 5, label: '00:05' },
                ],
            },
            { type: 'text', text: ' ' },
            { type: 'italic', children: [{ type: 'text', text: 'very' }] },
            { type: 'text', text: ' ' },
            { type: 'code', text: 'x*y' },
        ]);
    });
});

describe('parseChatMarkdown', () => {
    const text = (value: string) => [{ type: 'text', text: value }];

    it('splits paragraphs and lists', () => {
        expect(parseChatMarkdown('One\ntwo\n\n- a\n- b\n\n3. c', null)).toEqual([
            { type: 'paragraph', general: false, lines: [text('One'), text('two')] },
            { type: 'list', general: false, ordered: false, start: 1, items: [text('a'), text('b')] },
            { type: 'list', general: false, ordered: true, start: 3, items: [text('c')] },
        ]);
    });

    it('marks what is general knowledge, up to the next blank line', () => {
        expect(parseChatMarkdown('From the lesson.\n[general] Sleep helps:\n- walk\n\nBack to it.', null)).toEqual([
            { type: 'paragraph', general: false, lines: [text('From the lesson.')] },
            { type: 'paragraph', general: true, lines: [text('Sleep helps:')] },
            { type: 'list', general: true, ordered: false, start: 1, items: [text('walk')] },
            { type: 'paragraph', general: false, lines: [text('Back to it.')] },
        ]);
    });

    it('reads the mark in bold, on its own line, and keeps headings as bold lines', () => {
        expect(parseChatMarkdown('**[general]**\nRest well.\n\n## Summary', null)).toEqual([
            { type: 'paragraph', general: true, lines: [text('Rest well.')] },
            { type: 'paragraph', general: false, lines: [[{ type: 'bold', children: text('Summary') }]] },
        ]);
    });

    it('keeps a code block that is still being written', () => {
        expect(parseChatMarkdown('```js\nconst a = 1;', null)).toEqual([{ type: 'code', text: 'const a = 1;' }]);
    });
});
