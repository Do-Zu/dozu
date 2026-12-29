import { describe, expect, it } from 'vitest';
import { isPermissionAllowed } from '../src/window/permissions';

describe('permissions', () => {
    it('gives the UI the microphone and clipboard writing, and nothing else', () => {
        expect(isPermissionAllowed('media', 'app://dozu/en/topics/1')).toBe(true);
        expect(isPermissionAllowed('clipboard-sanitized-write', 'app://dozu/en/home')).toBe(true);
        expect(isPermissionAllowed('clipboard-read', 'app://dozu/en/home')).toBe(false);
        expect(isPermissionAllowed('geolocation', 'app://dozu/en/home')).toBe(false);
    });

    it('gives no other page anything', () => {
        for (const url of ['https://www.youtube.com/embed/x', 'app://dozu.evil/en', 'http://localhost:3000/en', 'data:text/html,x', '']) {
            expect(isPermissionAllowed('media', url)).toBe(false);
        }
    });

    it('gives the development UI the same, at its own address only', () => {
        expect(isPermissionAllowed('media', 'http://localhost:3000/en', 'http://localhost:3000')).toBe(true);
        expect(isPermissionAllowed('media', 'http://localhost:3001/en', 'http://localhost:3000')).toBe(false);
        expect(isPermissionAllowed('media', 'not a url', 'http://localhost:3000')).toBe(false);
    });
});
