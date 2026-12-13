import { describe, expect, it } from 'vitest';
import transcriptUtils from '../transcript.utils';

const found = (text: string, query: string) =>
    transcriptUtils.findMatches(text, query).map(([start, end]) => text.slice(start, end));

describe('formatTime', () => {
    it('shows minutes and seconds under an hour', () => {
        expect(transcriptUtils.formatTime(7.9)).toBe('00:07');
        expect(transcriptUtils.formatTime(3599)).toBe('59:59');
    });

    it('shows hours from an hour on', () => {
        expect(transcriptUtils.formatTime(3600)).toBe('1:00:00');
        expect(transcriptUtils.formatTime(4503)).toBe('1:15:03');
    });
});

describe('findMatches', () => {
    it('finds every match, ignoring case', () => {
        expect(found('Pace and pace', 'PACE')).toEqual(['Pace', 'pace']);
    });

    it('ignores accents, in either direction', () => {
        expect(found('Họ chạy đường dài', 'chay duong')).toEqual(['chạy đường']);
        expect(found('cafe', 'café')).toEqual(['cafe']);
    });

    it('keeps the accents of decomposed text inside the match', () => {
        const text = 'chạy bộ'.normalize('NFD');
        expect(found(text, 'chay')).toEqual(['chạy'.normalize('NFD')]);
    });

    it('returns offsets into the original text after characters outside the BMP', () => {
        expect(found('🏃 run', 'run')).toEqual(['run']);
    });

    it('matches nothing for a blank query', () => {
        expect(transcriptUtils.findMatches('text', '  ')).toEqual([]);
    });
});

describe('formatForCopy', () => {
    it('writes one timestamped line per segment', () => {
        const transcript = [
            { startTime: 7, endTime: 40, text: 'First' },
            { startTime: 78, endTime: 90, text: 'Second' },
        ];
        expect(transcriptUtils.formatForCopy(transcript)).toBe('[00:07] First\n[01:18] Second');
    });
});
