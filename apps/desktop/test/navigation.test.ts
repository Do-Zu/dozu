import { describe, expect, it } from 'vitest';
import { isAllowedNavigation } from '../src/window/navigation';

describe('navigation allow-list', () => {
    it('allows the app origin only', () => {
        expect(isAllowedNavigation('app://dozu/en/home')).toBe(true);
        expect(isAllowedNavigation('app://dozu.evil.com/x')).toBe(false);
        expect(isAllowedNavigation('https://example.com')).toBe(false);
    });
    it('matches the dev UI by origin, not by prefix', () => {
        const dev = 'http://localhost:3000';
        expect(isAllowedNavigation('http://localhost:3000/en/home', dev)).toBe(true);
        expect(isAllowedNavigation('http://localhost:30001/', dev)).toBe(false);
        expect(isAllowedNavigation('http://localhost:3000.evil.com/', dev)).toBe(false);
    });
    it('refuses data: pages and garbage from a page-initiated navigation', () => {
        expect(isAllowedNavigation('data:text/html,<script>1</script>')).toBe(false);
        expect(isAllowedNavigation('not a url')).toBe(false);
    });
});
