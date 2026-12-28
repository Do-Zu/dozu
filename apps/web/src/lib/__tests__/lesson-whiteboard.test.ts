import { afterEach, describe, expect, it, vi } from 'vitest';

const load = async (flag?: string, extra: Record<string, string> = {}) => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_DOZU_LESSON_WHITEBOARD', flag ?? '');
    for (const [name, value] of Object.entries(extra)) vi.stubEnv(name, value);
    return (await import('@/lib/lesson-whiteboard')).isLessonWhiteboardEnabled();
};

afterEach(() => vi.unstubAllEnvs());

describe('the setting that shows the lesson whiteboard', () => {
    it('is off by default, in the Website and in the Desktop App', async () => {
        expect(await load()).toBe(false);
        expect(await load(undefined, { NEXT_PUBLIC_DOZU_TARGET: 'desktop' })).toBe(false);
        expect(await load(undefined, { NODE_ENV: 'development' })).toBe(false);
    });

    it('is turned on by the exact value 1, in either build', async () => {
        expect(await load('1')).toBe(true);
        expect(await load('1', { NEXT_PUBLIC_DOZU_TARGET: 'desktop' })).toBe(true);
    });

    it('stays off for anything else', async () => {
        for (const value of ['0', 'true', 'yes', ' 1', '']) expect(await load(value)).toBe(false);
    });
});
