import { describe, expect, it } from 'vitest';
import { clampPanelSize } from '../panelSize.utils';

describe('the size of the floating notes', () => {
    const screen = { width: 1440, height: 860 };

    it('is what the drag asks for', () => {
        expect(clampPanelSize({ width: 700, height: 500 }, screen)).toEqual({ width: 700, height: 500 });
    });

    it('does not go under a readable size or past the screen', () => {
        expect(clampPanelSize({ width: 10, height: 10 }, screen)).toEqual({ width: 320, height: 240 });
        expect(clampPanelSize({ width: 5000, height: 5000 }, screen)).toEqual({ width: 1392, height: 812 });
    });

    it('stays on a screen smaller than the readable size', () => {
        expect(clampPanelSize({ width: 400, height: 400 }, { width: 300, height: 200 })).toEqual({
            width: 252,
            height: 152,
        });
    });
});
