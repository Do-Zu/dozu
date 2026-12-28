import { afterEach, describe, expect, it, vi } from 'vitest';

const load = async (env: { node: string; target?: string; flag?: string }) => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', env.node);
    vi.stubEnv('NEXT_PUBLIC_DOZU_TARGET', env.target ?? '');
    vi.stubEnv('NEXT_PUBLIC_DOZU_WHITEBOARD_SAMPLE', env.flag ?? '');
    return (await import('@/lib/whiteboard-sample')).isWhiteboardSampleEnabled();
};

afterEach(() => vi.unstubAllEnvs());

describe('who can open the sample whiteboard page', () => {
    it('is open when developing the Website', async () => {
        expect(await load({ node: 'development' })).toBe(true);
    });

    it('is closed in a production build, and in the Desktop App, even in its development run', async () => {
        expect(await load({ node: 'production' })).toBe(false);
        expect(await load({ node: 'production', target: 'desktop' })).toBe(false);
        expect(await load({ node: 'development', target: 'desktop' })).toBe(false);
    });

    it('is opened in any build by the setting, and only by the exact value 1', async () => {
        expect(await load({ node: 'production', flag: '1' })).toBe(true);
        expect(await load({ node: 'production', target: 'desktop', flag: '1' })).toBe(true);
        expect(await load({ node: 'production', flag: 'true' })).toBe(false);
        expect(await load({ node: 'production', flag: '0' })).toBe(false);
    });
});
