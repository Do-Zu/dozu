/** The timer's value at the moment it started running. */
export interface ITimerAnchor {
    at: number;
    seconds: number;
}

/**
 * The timer's value now, worked out from the clock. Ticks are not counted: they stop while the computer sleeps and
 * are slowed down in a hidden window.
 */
export function readTimer({ at, seconds }: ITimerAnchor, mode: 'countdown' | 'stopwatch', now: number): number {
    const passed = Math.max(0, now - at) / 1000;
    if (mode === 'stopwatch') return Math.floor(seconds + passed);
    return Math.max(0, Math.ceil(seconds - passed));
}
