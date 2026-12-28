'use client';

import { createContext, useContext } from 'react';
import type { ItemColor, Tool } from './types';

/** What the nodes of the board need from the board, without putting functions into every node. */
export interface BoardUiValue {
    tool: Tool;
    editingId: string | null;
    zoomPercent: number;
    askAbout(partId: string): void;
    beginEdit(itemId: string): void;
    /** `refocus`: the board takes focus back (the note ended from the keyboard, or focus was left nowhere). */
    commitText(itemId: string | null, text: string, refocus: boolean): void;
    setItemColor(itemId: string, color: ItemColor): void;
    deleteItem(itemId: string): void;
}

const BoardUi = createContext<BoardUiValue | null>(null);
export const BoardUiProvider = BoardUi.Provider;

export const useBoardUi = (): BoardUiValue => {
    const v = useContext(BoardUi);
    if (!v) throw new Error('useBoardUi: no whiteboard around this component');
    return v;
};

/** React Flow reads these class names: no dragging, panning or wheel zoom from inside the element. */
export const NO_DRAG = 'nodrag nopan';
export const NO_DRAG_WHEEL = 'nodrag nopan nowheel';
