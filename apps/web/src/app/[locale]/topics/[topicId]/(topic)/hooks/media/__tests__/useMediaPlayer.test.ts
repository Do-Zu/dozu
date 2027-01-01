import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A minimal stand-in for the hooks the player hook uses: one slot per call, kept between renders, so a second render can be compared with the first. */
const slots: unknown[] = [];
let at = 0;
vi.mock('react', () => ({
    useRef: (initial: unknown) => {
        const i = at++;
        slots[i] ??= { current: initial };
        return slots[i];
    },
    useCallback: (fn: unknown, deps: unknown[]) => {
        const i = at++;
        const kept = slots[i] as { fn: unknown; deps: unknown[] } | undefined;
        if (kept && kept.deps.length === deps.length && kept.deps.every((d, k) => Object.is(d, deps[k]))) return kept.fn;
        slots[i] = { fn, deps };
        return fn;
    },
}));

import useMediaPlayer from '../useMediaPlayer';

const useOnePass = () => {
    at = 0;
    return useMediaPlayer();
};

describe('the functions of the media player hook', () => {
    beforeEach(() => {
        slots.length = 0;
    });

    it('keep their identity from one render to the next: the whiteboard gives them to effects, and an effect that runs again pauses the video again', () => {
        const earlier = useOnePass();
        const later = useOnePass();
        for (const name of ['registerPlayer', 'seekTo', 'seekToPaused', 'play', 'pause'] as const) expect(later[name], name).toBe(earlier[name]);
    });

    it('still reach the player that was registered last', () => {
        const calls: string[] = [];
        const { registerPlayer } = useOnePass();
        const { pause, play, seekTo } = useOnePass();
        registerPlayer({ pause: () => calls.push('pause'), play: () => calls.push('play'), seekTo: (s: number) => calls.push(`seek ${s}`) } as never);
        pause();
        play();
        seekTo(3);
        expect(calls).toEqual(['pause', 'play', 'seek 3']);
    });
});
