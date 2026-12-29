import { describe, expect, it } from 'vitest';
import { Box, isFromSelectMenu, placeSelectMenu, visibleBounds } from '../selectMenu.utils';

// the tests run without a DOM: only what the function reads is stood in for
const element = (inDialog = false) => ({ closest: () => (inDialog ? {} : null) }) as unknown as Element;
const textIn = (parent: Element) => ({ parentElement: parent }) as unknown as Node;
const menuWith = (...inside: Element[]) => ({ contains: (node: Element) => inside.includes(node) }) as unknown as Node;

describe('isFromSelectMenu', () => {
    it('is true for the menu and for text in it', () => {
        const button = element();
        expect(isFromSelectMenu(button, menuWith(button))).toBe(true);
        expect(isFromSelectMenu(textIn(button), menuWith(button))).toBe(true);
    });

    it('is true for a dialog, which is not inside the menu', () => {
        expect(isFromSelectMenu(textIn(element(true)), menuWith())).toBe(true);
    });

    it('is false for lesson text and for no target', () => {
        expect(isFromSelectMenu(textIn(element()), menuWith())).toBe(false);
        expect(isFromSelectMenu(element(), null)).toBe(false);
        expect(isFromSelectMenu(null, menuWith())).toBe(false);
    });
});

describe('visibleBounds', () => {
    it('cuts the panel to the window', () => {
        const panel = { left: -20, top: 10, right: 900, bottom: 900 };
        expect(visibleBounds(panel, { width: 800, height: 600 })).toEqual({ left: 0, top: 10, right: 800, bottom: 600 });
    });
});

describe('placeSelectMenu', () => {
    const menu = { width: 232, height: 200 };
    const panel = { left: 100, top: 0, right: 460, bottom: 700 };
    const selection = (top: number, height = 40, left = 120, right = 400): Box => ({ left, top, right, bottom: top + height });

    const covers = (place: { left: number; top: number; maxHeight?: number }, text: Box) =>
        place.left < text.right &&
        place.left + menu.width > text.left &&
        place.top < text.bottom &&
        place.top + (place.maxHeight ?? menu.height) > text.top;

    it('goes to the preferred side when it fits', () => {
        expect(placeSelectMenu(selection(300), menu, panel, 'below')).toEqual({ left: 120, top: 348 });
        expect(placeSelectMenu(selection(300), menu, panel, 'above')).toEqual({ left: 120, top: 92 });
    });

    it('flips to the other side when the preferred one has no room', () => {
        expect(placeSelectMenu(selection(600), menu, panel, 'below').top).toBe(392);
        expect(placeSelectMenu(selection(50), menu, panel, 'above').top).toBe(98);
    });

    it('stays inside the panel sideways', () => {
        expect(placeSelectMenu(selection(300, 40, 400, 450), menu, panel, 'below').left).toBe(224);
        expect(placeSelectMenu(selection(300, 40, 0, 90), menu, panel, 'below').left).toBe(104);
    });

    it('goes beside the text when neither above nor below holds it', () => {
        const wide = { left: 0, top: 0, right: 900, bottom: 300 };
        const text = selection(100, 100, 100, 300);
        const place = placeSelectMenu(text, menu, wide, 'below');
        expect(place).toEqual({ left: 308, top: 96 });
        expect(covers(place, text)).toBe(false);
    });

    it('shrinks into the roomier side rather than cover the text', () => {
        const short = { ...panel, bottom: 300 };
        const text = selection(100, 60);
        const place = placeSelectMenu(text, menu, short, 'above');
        expect(place).toEqual({ left: 120, top: 168, maxHeight: 128 });
        expect(covers(place, text)).toBe(false);
    });

    it('stays inside the panel when the selection fills it', () => {
        const place = placeSelectMenu(selection(0, 700), menu, panel, 'below');
        expect(place).toEqual({ left: 120, top: 496, maxHeight: 200 });
    });
});
