/**
 * The tiles that stand in for the parts of the board while a question waits: a grid in screen pixels, so that the zoom of the
 * camera cannot make a name small. Pure: the width and the height of the board and the number of parts say how many columns,
 * how high a tile is and how large its name is (docs/whiteboard-step-questions.md, "Larger parts while a question waits").
 */

export const GRID = {
    /** The least width of a tile, for the columns. */
    tileMin: 130,
    gap: 10,
    /** The margin between the grid and the edge of the board. */
    pad: 12,
    /** The margin above and below when the rows would just not fit with `pad`. */
    padTight: 6,
    minColumns: 2,
    maxColumns: 5,
    /** A tile is at least this high, and at most `tileMax` when there is room. It grows with its name. */
    minHeight: 56,
    maxHeight: 92,
    /** Under this height the name is 15 px, else 16. */
    lowHeight: 72,
} as const;

export interface AskGrid {
    columns: number;
    rows: number;
    tileWidth: number;
    /** The height a tile has at least: it grows when its name needs more lines. */
    tileHeight: number;
    /** The size of a name in px. */
    fontSize: 15 | 16;
    /** The rows do not fit the height of the board at the least height: the grid scrolls inside the board. */
    scrolls: boolean;
    /**
     * The least height of the whole grid, padding included, in px: the height of the board, or the height of the rows at their
     * highest when that is less. The rows share it, each as high as its name needs at least, so that one row with a long name does
     * not push the grid past the board while the others keep their height.
     */
    gridHeight: number;
}

export const askGrid = ({ width, height, count }: { width: number; height: number; count: number }): AskGrid => {
    const { gap, pad, tileMin } = GRID;
    const fit = Math.floor((Math.max(0, width) + gap) / (tileMin + gap));
    const columns = Math.max(GRID.minColumns, Math.min(GRID.maxColumns, fit, count));
    const rows = Math.max(1, Math.ceil(count / columns));
    const room = (Math.max(0, height) - 2 * pad - gap * (rows - 1)) / rows;
    const tileHeight = Math.min(GRID.maxHeight, Math.max(GRID.minHeight, room));
    const tileWidth = (Math.max(0, width) - 2 * pad - gap * (columns - 1)) / columns;
    return {
        columns,
        rows,
        tileWidth,
        tileHeight,
        fontSize: tileHeight < GRID.lowHeight ? 15 : 16,
        scrolls: room < GRID.minHeight,
        gridHeight: Math.min(Math.max(0, height), rows * GRID.maxHeight + gap * (rows - 1) + 2 * pad),
    };
};
