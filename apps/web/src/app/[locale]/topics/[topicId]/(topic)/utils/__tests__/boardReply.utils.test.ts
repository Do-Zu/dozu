import { describe, expect, it } from 'vitest';
import { stripPartMarks } from '../boardReply.utils';

describe('stripPartMarks', () => {
    it('takes the marks that light a part out of the text, and the space before them', () => {
        expect(stripPartMarks('The Driver [#driver] asks the Cluster Manager [#cm] for machines [12:24].')).toBe(
            'The Driver asks the Cluster Manager for machines [12:24].',
        );
    });

    it('leaves places, [general] and any other bracket alone', () => {
        const text = '[general] It is common. See [12:24] and [p. 4] and [a note].';
        expect(stripPartMarks(text)).toBe(text);
    });

    it('does not read a long bracket as a mark', () => {
        const text = `[#${'x'.repeat(50)}] stays`;
        expect(stripPartMarks(text)).toBe(text);
    });
});
