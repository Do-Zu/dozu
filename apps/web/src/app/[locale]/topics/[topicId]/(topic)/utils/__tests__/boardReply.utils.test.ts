import { describe, expect, it } from 'vitest';
import { latestLit, splitReply, stripPartMarks } from '../boardReply.utils';

describe('stripPartMarks', () => {
    it('takes a part mark and the offer mark out, and keeps places and [general]', () => {
        expect(stripPartMarks('The Driver [#driver] asks [12:24]. [show-answer] [general] More.')).toBe('The Driver asks [12:24]. [general] More.');
    });
});

describe('splitReply', () => {
    it('is one lesson stretch when nothing is general knowledge', () => {
        expect(splitReply('The Driver asks first [12:24].')).toEqual([{ general: false, text: 'The Driver asks first [12:24].' }]);
    });

    it('marks the sentence that starts with [general], and not the one before it', () => {
        expect(splitReply('The lesson says so [12:24]. [general] By default one task runs per core. Then back.')).toEqual([
            { general: false, text: 'The lesson says so [12:24].' },
            { general: true, text: 'By default one task runs per core.' },
            { general: false, text: 'Then back.' },
        ]);
    });

    it('never shows the mark as text, also when the answer ends inside the stretch', () => {
        const out = splitReply('[general] It depends on the mode');
        expect(out).toEqual([{ general: true, text: 'It depends on the mode' }]);
        expect(JSON.stringify(out)).not.toContain('[general]');
    });
});

describe('latestLit', () => {
    it('is what the answer being written has lit so far, then what the last kept answer lit', () => {
        const messages = [
            { role: 'user', text: 'q' },
            { role: 'tutor', lit: ['a'] },
            { role: 'user', text: 'q2' },
            { role: 'tutor', lit: ['b', 'c'] },
        ];
        expect(latestLit(messages, { lit: ['x'] })).toEqual(['x']);
        expect(latestLit(messages, null)).toEqual(['b', 'c']);
        expect(latestLit([{ role: 'user' }], null)).toEqual([]);
        expect(latestLit([{ role: 'tutor' }], null)).toEqual([]);
    });
});
