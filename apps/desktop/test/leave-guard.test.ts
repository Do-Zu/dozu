import { describe, expect, it, vi } from 'vitest';
import { createLeaveGuard, leaveDialogOptions, leaveDialogText } from '../src/window/leave-guard';

function setup(choice: number | Error, locale = 'en') {
    const event = { preventDefault: vi.fn() };
    const showMessageBox = vi.fn(() => {
        if (choice instanceof Error) throw choice;
        return choice;
    });
    const onStay = vi.fn();
    const handler = createLeaveGuard({ getLocale: () => locale, showMessageBox, onStay });
    return { event, showMessageBox, onStay, handler };
}

describe('leave guard (will-prevent-unload)', () => {
    it('leave: ignores the page\'s beforeunload so the window can close', () => {
        const { event, handler, onStay } = setup(1);
        handler(event);
        expect(event.preventDefault).toHaveBeenCalledTimes(1);
        expect(onStay).not.toHaveBeenCalled();
    });

    it('stay: keeps the unload blocked and tells the caller', () => {
        const { event, handler, onStay } = setup(0);
        handler(event);
        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(onStay).toHaveBeenCalledTimes(1);
    });

    it('a dialog that fails counts as stay', () => {
        const { event, handler, onStay } = setup(new Error('no window'));
        handler(event);
        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(onStay).toHaveBeenCalledTimes(1);
    });

    it('asks in the stored locale, read at the moment of the question', () => {
        let locale = 'en';
        const showMessageBox = vi.fn(() => 0);
        const handler = createLeaveGuard({ getLocale: () => locale, showMessageBox });
        handler({ preventDefault: vi.fn() });
        locale = 'vi';
        handler({ preventDefault: vi.fn() });
        expect(showMessageBox.mock.calls[0][0].buttons).toEqual(['Stay', 'Leave']);
        expect(showMessageBox.mock.calls[1][0].buttons).toEqual(['Ở lại', 'Rời đi']);
    });
});

describe('leave dialog', () => {
    it('Stay is the first, default and Esc button', () => {
        const o = leaveDialogOptions('en');
        expect(o.buttons[o.defaultId]).toBe('Stay');
        expect(o.buttons[o.cancelId]).toBe('Stay');
        expect(o.buttons[1]).toBe('Leave');
    });
    it('every locale has all its strings; an unknown one falls back to English', () => {
        for (const l of ['en', 'vi']) for (const v of Object.values(leaveDialogText(l))) expect(v.length).toBeGreaterThan(0);
        expect(leaveDialogText('fr')).toEqual(leaveDialogText('en'));
    });
});
