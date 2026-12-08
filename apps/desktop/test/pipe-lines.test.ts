import { describe, expect, it } from 'vitest';
import { PassThrough } from 'node:stream';
import { pipeLines } from '../src/supervisor/launchers';

describe('pipeLines', () => {
    it('emits whole lines, handles CRLF, and flushes a last line with no newline', () => {
        const s = new PassThrough();
        const out: string[] = [];
        pipeLines(s, (l) => out.push(l));
        s.write('one\r\ntw');
        s.write('o\nTypeError: boom at x');
        s.end();
        return new Promise<void>((resolve) =>
            s.on('end', () => {
                expect(out).toEqual(['one', 'two', 'TypeError: boom at x']);
                resolve();
            }),
        );
    });
});
