import { describe, expect, it } from 'vitest';
import { playableSoundSrc } from '../playableSoundSrc';

describe('playableSoundSrc', () => {
    it('turns a saved data: URL into a blob: URL, which the desktop media-src policy allows', async () => {
        const url = await playableSoundSrc('data:audio/wav;base64,UklGRg==');

        expect(url).toMatch(/^blob:/);
        const blob = await (await fetch(url!)).blob();
        expect(blob.type).toBe('audio/wav');
        expect(await blob.text()).toBe('RIFF');
    });

    it('leaves a web address as it is', async () => {
        expect(await playableSoundSrc('https://example.com/rain.mp3')).toBe('https://example.com/rain.mp3');
    });
});
