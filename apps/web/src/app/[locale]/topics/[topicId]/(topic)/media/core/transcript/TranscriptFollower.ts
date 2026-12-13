const CHECK_EVERY_MS = 250;
// shares of the panel's height: where a scrolled-to segment lands, and how low one may sit before it is moved
const LAND_AT = 0.15;
const LOWEST = 0.8;
const SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'];

export interface TranscriptFollowerOptions {
    /** The element that scrolls; each segment in it carries `data-start-time`, in transcript order. */
    panel: HTMLElement;
    /** Where the pointer can be released after going down in the panel. */
    page: EventTarget;
    startTimes: number[];
    getCurrentTime: () => number | null;
    isSelecting: () => boolean;
    onCurrentChange: (index: number) => void;
    onAutoScrollChange: (on: boolean) => void;
}

/**
 * Follows playback through a transcript: tracks which segment is playing and, while auto-scroll is on, keeps
 * it in view. Scrolling by hand switches auto-scroll off.
 */
export class TranscriptFollower {
    private autoScroll = true;
    private current = -1;
    private pointerDown = false;

    constructor(private readonly options: TranscriptFollowerOptions) {}

    setAutoScroll(on: boolean): void {
        if (on === this.autoScroll) return;
        this.autoScroll = on;
        this.options.onAutoScrollChange(on);
        if (on) this.keepCurrentInView();
    }

    /** Returns a function that stops following. */
    start(): () => void {
        const { panel, page } = this.options;
        const listening = new AbortController();
        const { signal } = listening;
        const release = () => (this.pointerDown = false);

        panel.addEventListener('wheel', (event) => this.onWheel(event as WheelEvent), { signal, passive: true });
        panel.addEventListener('touchmove', () => this.setAutoScroll(false), { signal, passive: true });
        panel.addEventListener('keydown', (event) => this.onKeyDown(event as KeyboardEvent), { signal });
        panel.addEventListener('pointerdown', (event) => this.onPointerDown(event as PointerEvent), { signal });
        page.addEventListener('pointerup', release, { signal });
        page.addEventListener('pointercancel', release, { signal });
        const timer = setInterval(() => this.check(), CHECK_EVERY_MS);

        return () => {
            clearInterval(timer);
            listening.abort();
        };
    }

    private check(): void {
        const index = this.playingIndex();
        if (index !== this.current) {
            this.current = index;
            this.options.onCurrentChange(index);
        }
        if (this.autoScroll) this.keepCurrentInView();
    }

    /** The last segment that has started; -1 before playback does. */
    private playingIndex(): number {
        const time = this.options.getCurrentTime();
        if (!time) return -1;
        return this.options.startTimes.reduce((found, start, index) => (start <= time ? index : found), -1);
    }

    private keepCurrentInView(): void {
        if (this.pointerDown || this.options.isSelecting()) return;

        const { panel } = this.options;
        const segment = panel.querySelectorAll('[data-start-time]')[this.current];
        if (!segment) return;

        const { top, height } = segment.getBoundingClientRect();
        const offset = top - panel.getBoundingClientRect().top;
        if (offset >= 0 && offset + height <= panel.clientHeight * LOWEST) return;

        panel.scrollTo({ top: panel.scrollTop + offset - panel.clientHeight * LAND_AT, behavior: 'smooth' });
    }

    private onWheel({ deltaY, ctrlKey }: WheelEvent): void {
        // ctrl+wheel zooms the page
        if (deltaY && !ctrlKey) this.setAutoScroll(false);
    }

    private onKeyDown({ key }: KeyboardEvent): void {
        if (SCROLL_KEYS.includes(key)) this.setAutoScroll(false);
    }

    private onPointerDown({ target, offsetX }: PointerEvent): void {
        const { panel } = this.options;
        if (target === panel && offsetX >= panel.clientWidth) {
            this.setAutoScroll(false);
            return;
        }
        this.pointerDown = true;
    }
}
