import { afterEach, describe, expect, it, vi } from 'vitest';

const load = async (flag?: string, extra: Record<string, string> = {}) => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_DOZU_LESSON_WHITEBOARD', flag ?? '');
    for (const [name, value] of Object.entries(extra)) vi.stubEnv(name, value);
    return (await import('@/lib/lesson-whiteboard')).isLessonWhiteboardEnabled();
};

afterEach(() => vi.unstubAllEnvs());

describe('the setting that hides the lesson whiteboard', () => {
    it('shows it by default, in the Website and in the Desktop App', async () => {
        expect(await load()).toBe(true);
        expect(await load(undefined, { NEXT_PUBLIC_DOZU_TARGET: 'desktop' })).toBe(true);
        expect(await load(undefined, { NODE_ENV: 'development' })).toBe(true);
    });

    it('hides it for the exact value 0, in either build', async () => {
        expect(await load('0')).toBe(false);
        expect(await load('0', { NEXT_PUBLIC_DOZU_TARGET: 'desktop' })).toBe(false);
    });

    it('keeps showing it for anything else', async () => {
        for (const value of ['1', 'false', 'off', ' 0', '']) expect(await load(value)).toBe(true);
    });
});
