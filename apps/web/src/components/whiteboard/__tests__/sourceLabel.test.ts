import { describe, expect, it } from 'vitest';
import { sourceLabel } from '../sourceLabel';

/** The messages of the `whiteboard` namespace the label uses, in Vietnamese. */
const vi: Record<string, string> = { 'source.lesson': 'Bài học {at}', 'source.lessonPage': 'Bài học tr. {page}', 'source.added': 'AI thêm vào' };
const t = (key: string, values: Record<string, string | number> = {}) =>
    (vi[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));

describe('where a part comes from', () => {
    it('writes a PDF page the way the reply does, whatever way the AI wrote it', () => {
        for (const at of ['p. 2', 'p.2', 'P. 2', 'page 2', 'trang 2', '2', ' p. 2 ']) {
            expect(sourceLabel({ source: 'lesson', at }, t)).toBe('Bài học tr. 2');
        }
    });

    it('keeps a video time as it is', () => {
        expect(sourceLabel({ source: 'lesson', at: '12:24' }, t)).toBe('Bài học 12:24');
        expect(sourceLabel({ source: 'lesson', at: '1:02:03' }, t)).toBe('Bài học 1:02:03');
    });

    it('says nothing for a lesson part with no place, and says "added" for the AI’s own', () => {
        expect(sourceLabel({ source: 'lesson', at: '' }, t)).toBe('');
        expect(sourceLabel({ source: 'added', at: '' }, t)).toBe('AI thêm vào');
    });
});
