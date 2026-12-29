import { describe, expect, it } from 'vitest';
import { isFromSelectMenu } from '../selectMenu.utils';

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
