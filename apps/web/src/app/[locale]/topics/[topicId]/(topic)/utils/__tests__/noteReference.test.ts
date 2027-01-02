import { describe, expect, it } from 'vitest';
import noteReferenceUtils from '../note-reference.utils';

const encode = noteReferenceUtils.encodeReference.bind(noteReferenceUtils);

describe('note references', () => {
    it('links to the moment in the video, the first second included', () => {
        const url = (timestamp: number) =>
            noteReferenceUtils.getOriginUrl({ type: 'youtube', videoId: 'abc', timestamp });
        expect(url(42)).toBe('https://www.youtube.com/watch?v=abc&t=42s');
        expect(url(0)).toBe('https://www.youtube.com/watch?v=abc&t=0s');
        expect(noteReferenceUtils.getOriginUrl({ type: 'media', timestamp: 42 })).toBeNull();
    });

    it('writes a position as a clock time', () => {
        expect(noteReferenceUtils.formatPosition(42)).toBe('0:42');
        expect(noteReferenceUtils.formatPosition(3725)).toBe('1:02:05');
    });
});
