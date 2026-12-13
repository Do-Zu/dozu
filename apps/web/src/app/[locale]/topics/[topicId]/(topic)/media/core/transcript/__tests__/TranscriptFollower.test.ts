import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TranscriptFollower } from '../TranscriptFollower';

const ROW = 50;
const HEIGHT = 500;

/** A 500px panel over rows of 50px each, one row per start time. */
function make(startTimes = Array.from({ length: 40 }, (_, i) => i * 10)) {
    let time: number | null = 0;
    let selecting = false;
    const panel = Object.assign(new EventTarget(), {
        scrollTop: 0,
        clientHeight: HEIGHT,
        clientWidth: 300,
        scrollTo: vi.fn(({ top }: ScrollToOptions) => {
            panel.scrollTop = Math.max(0, top ?? 0);
        }),
        getBoundingClientRect: () => ({ top: 100 }),
        querySelectorAll: () =>
            startTimes.map((_, i) => ({
                getBoundingClientRect: () => ({ top: 100 + i * ROW - panel.scrollTop, height: ROW }),
            })),
    });
    const page = new EventTarget();
    const current = vi.fn();
    const autoScroll = vi.fn();
    const follower = new TranscriptFollower({
        panel: panel as unknown as HTMLElement,
        page,
        startTimes,
        getCurrentTime: () => time,
        isSelecting: () => selecting,
        onCurrentChange: current,
        onAutoScrollChange: autoScroll,
    });
    const stop = follower.start();

    return {
        follower,
        panel,
        page,
        current,
        autoScroll,
        stop,
        playAt(seconds: number | null) {
            time = seconds;
            vi.advanceTimersByTime(250);
        },
        select(value: boolean) {
            selecting = value;
        },
        input(type: string, detail: Record<string, unknown> = {}) {
            panel.dispatchEvent(Object.assign(new Event(type), detail));
        },
    };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('following the transcript', () => {
    it('marks the last segment that has started, through silent gaps too', () => {
        const { playAt, current } = make([0, 10, 30]);

        playAt(12);
        playAt(29);
        expect(current).toHaveBeenLastCalledWith(1);
        expect(current).toHaveBeenCalledTimes(1);

        playAt(30);
        expect(current).toHaveBeenLastCalledWith(2);
    });

    it('marks nothing before playback starts, or without a player', () => {
        const { playAt, current } = make();

        playAt(0);
        playAt(null);
        expect(current).not.toHaveBeenCalled();

        playAt(15);
        playAt(null);
        expect(current).toHaveBeenLastCalledWith(-1);
    });

    it('leaves the panel still while the current segment is comfortably visible', () => {
        const { playAt, panel } = make();

        playAt(70);

        expect(panel.scrollTo).not.toHaveBeenCalled();
    });

    it('brings a segment near the bottom, or out of view, up near the top', () => {
        const { playAt, panel } = make();

        playAt(80);
        expect(panel.scrollTop).toBe(8 * ROW - HEIGHT * 0.15);

        panel.scrollTop = 1500;
        playAt(90);
        expect(panel.scrollTop).toBe(9 * ROW - HEIGHT * 0.15);
    });

    it('starts with auto-scroll on, and switches it off when the panel is scrolled by hand', () => {
        for (const [type, detail] of [
            ['wheel', { deltaY: 40 }],
            ['touchmove', {}],
            ['keydown', { key: 'PageDown' }],
            // the scrollbar is the strip past the panel's content width
            ['pointerdown', { offsetX: 305 }],
        ] as const) {
            const { playAt, input, panel, autoScroll, stop } = make();

            input(type, detail);
            playAt(200);

            expect(autoScroll, type).toHaveBeenLastCalledWith(false);
            expect(panel.scrollTo, type).not.toHaveBeenCalled();
            stop();
        }
    });

    it('keeps auto-scroll on through input that does not scroll', () => {
        const { input, autoScroll } = make();

        input('wheel', { deltaY: 0 });
        input('wheel', { deltaY: 40, ctrlKey: true });
        input('keydown', { key: 'a' });
        input('pointerdown', { offsetX: 100 });

        expect(autoScroll).not.toHaveBeenCalled();
    });

    it('keeps marking the current segment with auto-scroll off', () => {
        const { follower, playAt, current, panel } = make();

        follower.setAutoScroll(false);
        playAt(200);

        expect(current).toHaveBeenLastCalledWith(20);
        expect(panel.scrollTo).not.toHaveBeenCalled();
    });

    it('jumps to the current segment as soon as auto-scroll is switched on', () => {
        const { follower, playAt, panel } = make();
        follower.setAutoScroll(false);
        playAt(200);

        follower.setAutoScroll(true);

        expect(panel.scrollTop).toBe(20 * ROW - HEIGHT * 0.15);
    });

    it('holds still while text is selected, then carries on', () => {
        const { playAt, select, panel } = make();

        select(true);
        playAt(200);
        expect(panel.scrollTo).not.toHaveBeenCalled();

        select(false);
        playAt(200);
        expect(panel.scrollTop).toBe(20 * ROW - HEIGHT * 0.15);
    });

    it('holds still while the pointer is down, wherever it is released', () => {
        const { playAt, input, page, panel } = make();

        input('pointerdown', { offsetX: 100 });
        playAt(200);
        expect(panel.scrollTo).not.toHaveBeenCalled();

        page.dispatchEvent(new Event('pointerup'));
        playAt(200);
        expect(panel.scrollTo).toHaveBeenCalled();
    });

    it('stops following when it is stopped', () => {
        const { playAt, input, stop, current, autoScroll } = make();

        stop();
        playAt(200);
        input('wheel', { deltaY: 40 });

        expect(current).not.toHaveBeenCalled();
        expect(autoScroll).not.toHaveBeenCalled();
    });
});
