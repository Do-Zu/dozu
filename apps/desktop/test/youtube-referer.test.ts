import { describe, expect, it } from 'vitest';
import { APP_REFERER, withAppReferer } from '../src/window/youtube-referer';

describe('the Referer of a YouTube embed', () => {
    it('names the app when the page sends none, as a page at app:// does', () => {
        expect(withAppReferer({ Accept: '*/*' })).toEqual({ Accept: '*/*', Referer: APP_REFERER });
    });

    it('keeps the one the page sends, as the development web server does', () => {
        const headers = { referer: 'http://localhost:3000/' };

        expect(withAppReferer(headers)).toEqual(headers);
    });

    it('is an https address, which is what YouTube accepts', () => {
        expect(new URL(APP_REFERER).protocol).toBe('https:');
    });
});
