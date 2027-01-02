import { describe, expect, it } from 'vitest';
import { boardUnderTiles } from '../boardUnderTiles';

/** The learner's own drawings are hidden with the scene while the tiles are up, and back after, without touching the store. */
describe('the board under the tiles', () => {
    it('hides the drawings (the viewport of the board) and cannot be reached while the tiles are up', () => {
        const under = boardUnderTiles(true);
        expect(under.className).toContain('[&_.react-flow__viewport]:invisible');
        expect(under.inert).toEqual({ inert: '' });
    });

    it('is as it always was when no tiles are up', () => {
        const under = boardUnderTiles(false);
        expect(under.className).toBe('h-full');
        expect(under.inert).toEqual({});
    });

    it('keeps the board itself: only the viewport is hidden, not the wrapper', () => {
        expect(boardUnderTiles(true).className).not.toMatch(/(^|\s)invisible/);
    });
});
