import { afterEach, describe, expect, it, vi } from 'vitest';

const load = async (env: { node: string; target?: string; flag?: string }) => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', env.node);
    vi.stubEnv('NEXT_PUBLIC_DOZU_TARGET', env.target ?? '');
    vi.stubEnv('NEXT_PUBLIC_DOZU_WHITEBOARD_EXPLAIN', env.flag ?? '');
    return (await import('@/lib/whiteboard-explain')).isWhiteboardExplainEnabled();
};

afterEach(() => vi.unstubAllEnvs());

describe('who gets the explaining board on a lesson page (the trial)', () => {
    it('is on in local development, for the Website and for the Desktop App pointed at the development server', async () => {
        expect(await load({ node: 'development' })).toBe(true);
        expect(await load({ node: 'development', target: 'desktop' })).toBe(true);
    });

    it('is off in what learners get: a production build of the Website or of the Desktop App, and in tests', async () => {
        expect(await load({ node: 'production' })).toBe(false);
        expect(await load({ node: 'production', target: 'desktop' })).toBe(false);
        expect(await load({ node: 'test' })).toBe(false);
    });

    it('is turned on in any build by the setting, and only by the exact value 1', async () => {
        expect(await load({ node: 'production', flag: '1' })).toBe(true);
        expect(await load({ node: 'production', target: 'desktop', flag: '1' })).toBe(true);
        expect(await load({ node: 'production', flag: 'true' })).toBe(false);
        expect(await load({ node: 'production', flag: '0' })).toBe(false);
    });
});
