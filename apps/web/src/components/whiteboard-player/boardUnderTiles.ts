/**
 * What the wrapper around the whiteboard gets while the tiles are up. The scene is hidden (`SceneView`'s `hidden`), and so are the
 * learner's own drawings: React Flow's viewport, with its nodes, edges and labels, is made invisible, while the board itself (its
 * border and dots) stays. The board store is not touched: nothing is removed and the undo history is the same, and the drawings are
 * back the moment the tiles go. The board is also `inert`, so nothing in it can be reached.
 */
export const boardUnderTiles = (tiles: boolean): { className: string; inert: Record<string, string> } => ({
    className: tiles ? 'h-full [&_.react-flow__viewport]:invisible' : 'h-full',
    inert: tiles ? { inert: '' } : {},
});
