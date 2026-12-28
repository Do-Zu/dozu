import { describe, expect, it } from 'vitest';
import { boardKeyIntent, focusAfterNoteEnds, focusIsIdle, textEditKeyIntent, type KeyLike } from '../keys';

const key = (k: string, extra: Partial<KeyLike> = {}): KeyLike => ({
    key: k,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    isComposing: false,
    keyCode: 0,
    inEditable: false,
    ...extra,
});

describe('boardKeyIntent', () => {
    it('undoes and redoes', () => {
        expect(boardKeyIntent(key('z', { ctrlKey: true }))).toEqual({ type: 'undo' });
        expect(boardKeyIntent(key('Z', { ctrlKey: true, shiftKey: true }))).toEqual({ type: 'redo' });
        expect(boardKeyIntent(key('z', { metaKey: true, shiftKey: true }))).toEqual({ type: 'redo' });
        expect(boardKeyIntent(key('y', { ctrlKey: true }))).toEqual({ type: 'redo' });
    });

    it('zooms with + and −, but leaves Ctrl and + to the browser', () => {
        expect(boardKeyIntent(key('+'))).toEqual({ type: 'zoomIn' });
        expect(boardKeyIntent(key('='))).toEqual({ type: 'zoomIn' });
        expect(boardKeyIntent(key('-'))).toEqual({ type: 'zoomOut' });
        expect(boardKeyIntent(key('−'))).toEqual({ type: 'zoomOut' });
        expect(boardKeyIntent(key('+', { ctrlKey: true }))).toBeNull();
        expect(boardKeyIntent(key('-', { ctrlKey: true }))).toBeNull();
    });

    it('deletes with Delete or Backspace, clears with Escape, and opens with Enter', () => {
        expect(boardKeyIntent(key('Delete'))).toEqual({ type: 'delete' });
        expect(boardKeyIntent(key('Backspace'))).toEqual({ type: 'delete' });
        expect(boardKeyIntent(key('Escape'))).toEqual({ type: 'escape' });
        expect(boardKeyIntent(key('Enter'))).toEqual({ type: 'enter' });
    });

    it('chooses a colour with the keys 1 to 4', () => {
        expect(boardKeyIntent(key('1'))).toEqual({ type: 'color', index: 0 });
        expect(boardKeyIntent(key('4'))).toEqual({ type: 'color', index: 3 });
        expect(boardKeyIntent(key('5'))).toBeNull();
        expect(boardKeyIntent(key('1', { inEditable: true }))).toBeNull();
        expect(boardKeyIntent(key('2', { isComposing: true }))).toBeNull();
    });

    it('steps with the arrows, 5 px or 20 px with Shift', () => {
        expect(boardKeyIntent(key('ArrowLeft'))).toEqual({ type: 'arrow', dx: -5, dy: 0 });
        expect(boardKeyIntent(key('ArrowDown'))).toEqual({ type: 'arrow', dx: 0, dy: 5 });
        expect(boardKeyIntent(key('ArrowRight', { shiftKey: true }))).toEqual({ type: 'arrow', dx: 20, dy: 0 });
        expect(boardKeyIntent(key('ArrowUp', { shiftKey: true }))).toEqual({ type: 'arrow', dx: 0, dy: -20 });
    });

    it('ignores other keys', () => {
        expect(boardKeyIntent(key('a'))).toBeNull();
        expect(boardKeyIntent(key('Tab'))).toBeNull();
        expect(boardKeyIntent(key('z'))).toBeNull();
    });

    it('does nothing while a person is typing, so a shortcut never fires in text', () => {
        for (const k of ['z', '+', '-', 'Delete', 'Backspace', 'Escape', 'ArrowLeft', 'Enter']) {
            expect(boardKeyIntent(key(k, { inEditable: true }))).toBeNull();
            expect(boardKeyIntent(key(k, { inEditable: true, ctrlKey: true }))).toBeNull();
        }
    });

    it('does nothing during an IME composition (Telex, VNI, UniKey), in either of the two ways browsers report it', () => {
        for (const k of ['z', '+', '-', 'Delete', 'Backspace', 'Escape', 'ArrowLeft', 'Enter', 's', 'f']) {
            expect(boardKeyIntent(key(k, { isComposing: true }))).toBeNull();
            expect(boardKeyIntent(key(k, { keyCode: 229 }))).toBeNull();
            expect(boardKeyIntent(key(k, { isComposing: true, ctrlKey: true }))).toBeNull();
        }
        expect(boardKeyIntent(key('Process'))).toBeNull();
    });
});

describe('textEditKeyIntent', () => {
    it('ends the text with Enter, and keeps a line break for Shift+Enter', () => {
        expect(textEditKeyIntent(key('Enter'))).toBe('commit');
        expect(textEditKeyIntent(key('Enter', { shiftKey: true }))).toBeNull();
    });

    it('ends the text with Escape, keeping what was typed', () => {
        expect(textEditKeyIntent(key('Escape'))).toBe('commit');
    });

    it('does not end the text when Enter or Escape belongs to the composition', () => {
        expect(textEditKeyIntent(key('Enter', { isComposing: true }))).toBeNull();
        expect(textEditKeyIntent(key('Enter', { keyCode: 229 }))).toBeNull();
        expect(textEditKeyIntent(key('Escape', { isComposing: true }))).toBeNull();
        expect(textEditKeyIntent(key('Process', { keyCode: 229 }))).toBeNull();
    });

    it('lets every other key through to the text', () => {
        expect(textEditKeyIntent(key('a'))).toBeNull();
        expect(textEditKeyIntent(key('Backspace'))).toBeNull();
    });
});

describe('focusAfterNoteEnds', () => {
    it('puts focus back on the board when the note was ended from the keyboard', () => {
        expect(focusAfterNoteEnds({ by: 'key' })).toBe('now');
    });

    it('leaves focus where the person put it when another control took it', () => {
        expect(focusAfterNoteEnds({ by: 'blur', focusWentTo: 'other' })).toBe('never');
    });

    it('does not pull focus when it is already on the board', () => {
        expect(focusAfterNoteEnds({ by: 'blur', focusWentTo: 'board' })).toBe('never');
    });

    it('waits to see whether anything took focus when the blur left it nowhere (a click into the video player does)', () => {
        expect(focusAfterNoteEnds({ by: 'blur', focusWentTo: 'nothing' })).toBe('if-idle');
    });

    it('counts only the page itself as idle: a frame that holds focus is not', () => {
        expect(focusIsIdle(null)).toBe(true);
        expect(focusIsIdle(({ tagName: 'BODY' } as Element))).toBe(true);
        expect(focusIsIdle(({ tagName: 'IFRAME' } as Element))).toBe(false);
        expect(focusIsIdle(({ tagName: 'TEXTAREA' } as Element))).toBe(false);
    });
});
