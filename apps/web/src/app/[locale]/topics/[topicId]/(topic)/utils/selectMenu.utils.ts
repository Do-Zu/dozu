/**
 * Whether an event came from the selection menu or from a dialog it opened. The dialog is drawn outside the menu in the
 * page, so it is known by its role. Such an event must not be read as the Learner selecting other lesson text.
 */
export function isFromSelectMenu(target: EventTarget | null, menu: Node | null): boolean {
    const node = target as Node | null;
    // a selection starts on a text node as often as on an element
    const element = node && ('closest' in node ? (node as Element) : node.parentElement);
    if (!element) return false;
    return !!menu?.contains(element) || !!element.closest('[role="dialog"]');
}

export interface Box {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

export interface MenuPlace {
    left: number;
    top: number;
    /** Set when the menu has to be shorter than it is, and scroll. */
    maxHeight?: number;
}

/** The space kept between the menu and the selected text, and between the menu and the edge of its bounds. */
const gap = 8;
const margin = 4;
/** Less room than one row is no room. */
const smallestHeight = 48;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

/** The part of a panel that is inside the window. */
export function visibleBounds(panel: Box, window: { width: number; height: number }): Box {
    return {
        left: Math.max(panel.left, 0),
        top: Math.max(panel.top, 0),
        right: Math.min(panel.right, window.width),
        bottom: Math.min(panel.bottom, window.height),
    };
}

/**
 * Where the selection menu goes: inside the bounds and off the selected text. It takes the preferred side of the text,
 * else the other one, else beside the text, else the roomier side at a smaller height. Only a selection that fills the
 * bounds is covered.
 */
export function placeSelectMenu(
    selection: Box,
    menu: { width: number; height: number },
    bounds: Box,
    prefer: 'above' | 'below',
): MenuPlace {
    const minLeft = bounds.left + margin;
    const maxLeft = bounds.right - margin - menu.width;
    const minTop = bounds.top + margin;
    const maxBottom = bounds.bottom - margin;
    const left = clamp(selection.left, minLeft, maxLeft);

    const room = { below: maxBottom - (selection.bottom + gap), above: selection.top - gap - minTop };
    const topOn = (side: 'above' | 'below', height: number) =>
        side === 'below' ? selection.bottom + gap : selection.top - gap - height;

    const other = prefer === 'below' ? 'above' : 'below';
    for (const side of [prefer, other] as const) {
        if (room[side] >= menu.height) return { left, top: topOn(side, menu.height) };
    }

    const beside = [selection.right + gap, selection.left - gap - menu.width].find((x) => x >= minLeft && x <= maxLeft);
    if (beside !== undefined && maxBottom - minTop >= menu.height) {
        return { left: beside, top: clamp(selection.top, minTop, maxBottom - menu.height) };
    }

    const roomier = room.below >= room.above ? 'below' : 'above';
    if (room[roomier] >= smallestHeight) return { left, top: topOn(roomier, room[roomier]), maxHeight: room[roomier] };

    const maxHeight = Math.min(menu.height, maxBottom - minTop);
    return { left, top: maxBottom - maxHeight, maxHeight };
}
