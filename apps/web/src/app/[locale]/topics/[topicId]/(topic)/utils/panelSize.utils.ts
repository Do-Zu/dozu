export interface PanelSize {
    width: number;
    height: number;
}

const MIN_WIDTH = 320;
const MIN_HEIGHT = 240;
/** What stays free between the panel and the edges of the window: its own distance from the corner, on both sides. */
const GAP = 48;

/** Keeps a panel large enough to read and small enough to stay on the screen, which wins when the two disagree. */
export function clampPanelSize({ width, height }: PanelSize, viewport: PanelSize): PanelSize {
    return {
        width: Math.min(Math.max(width, MIN_WIDTH), viewport.width - GAP),
        height: Math.min(Math.max(height, MIN_HEIGHT), viewport.height - GAP),
    };
}
