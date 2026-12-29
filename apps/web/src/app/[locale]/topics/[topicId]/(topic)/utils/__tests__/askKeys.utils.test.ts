import { describe, expect, it } from 'vitest';
import { askKeyAction } from '../askKeys.utils';

describe('askKeyAction', () => {
    it('Enter sends, Shift+Enter breaks nothing and sends nothing', () => {
        expect(askKeyAction({ key: 'Enter' }, false)).toBe('send');
        expect(askKeyAction({ key: 'Enter', shiftKey: true }, false)).toBe('none');
    });

    it('Esc stops an answer that is coming, and otherwise does nothing', () => {
        expect(askKeyAction({ key: 'Escape' }, true)).toBe('stop');
        expect(askKeyAction({ key: 'Escape' }, false)).toBe('none');
    });

    it('does nothing while a Vietnamese input method is composing (isComposing, or keyCode 229)', () => {
        for (const key of ['Enter', 'Escape']) {
            expect(askKeyAction({ key, isComposing: true }, true)).toBe('none');
            expect(askKeyAction({ key, keyCode: 229 }, true)).toBe('none');
        }
    });

    it('leaves every other key to the field, including digits, space and Delete that are board shortcuts', () => {
        for (const key of ['1', '4', ' ', 'Delete', 'Backspace', 'z', '+']) expect(askKeyAction({ key }, true)).toBe('none');
    });
});
