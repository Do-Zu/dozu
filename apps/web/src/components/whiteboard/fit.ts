/**
 * Room kept above the top of the board, for the React Flow credit in the corner. The bar of a selected part goes below it when the part is
 * near the top, and the "board is full" notice is shown only at the limit, so the parts can use the rest.
 */
export const FIT_TOP = 36;
/** Room kept at the sides. */
export const FIT_SIDE = 28;
/** Air between the highest bar and the lowest part. */
export const BARS_GAP = 12;
/** What the fit kept at the bottom before the bars were measured. */
const DEFAULT_ROOM = 96;
/** The least height the parts keep, so a short board still shows them. */
const MIN_VIEW = 80;

/**
 * How much of the board's bottom the tools and the zoom bar take, from the top of the highest of them down to the edge, plus a gap.
 * One row or two (they wrap on a narrow board) give different answers, so the parts never sit under either.
 * Both numbers are page coordinates (bottom of the board, tops of the bars).
 */
export const barsRoom = (boardBottom: number, barTops: readonly number[]): number => {
    if (barTops.length === 0) return DEFAULT_ROOM;
    return Math.max(0, boardBottom - Math.min(...barTops)) + BARS_GAP;
};

/** The padding for fitView in pixels. The bottom is the room the bars take, cut back on a short board so the view keeps some height. */
export const fitPadding = (room: number, boardHeight: number) => {
    const bottom = Math.max(0, Math.min(room, boardHeight - FIT_TOP - MIN_VIEW));
    return { top: `${FIT_TOP}px`, bottom: `${bottom}px`, left: `${FIT_SIDE}px`, right: `${FIT_SIDE}px` } as const;
};
