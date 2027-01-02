/**
 * What the wrapper around the whiteboard gets while the tiles are up. The scene is hidden (`SceneView`'s `hidden`), and so are the
 * learner's own drawings: React Flow's viewport, with its nodes, edges and labels, is made transparent (`visibility` would not do: React Flow sets it on every node), while the board itself (its
 * border and dots) stays. The board store is not touched: nothing is removed and the undo history is the same, and the drawings are
 * back the moment the tiles go. The board is also `inert`, so nothing in it can be reached.
 */
export const boardUnderTiles = (tiles: boolean): { className: string; inert: Record<string, string> } => ({
    // Tailwind reads an underscore in a variant as a space: the two in React Flow's class name are escaped (String.raw, so that the
    // source holds the same single backslashes as the class, which is what Tailwind scans)
    className: tiles ? String.raw`h-full [&_.react-flow\_\_viewport]:opacity-0` : 'h-full',
    inert: tiles ? { inert: '' } : {},
});
