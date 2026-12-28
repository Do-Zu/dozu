/** The parts of a keyboard event that the board needs, so the rules can be tested without a browser. */
export interface KeyLike {
    key: string;
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
    /** `KeyboardEvent.isComposing`: an input method (Telex, VNI, UniKey) is building a character. */
    isComposing: boolean;
    keyCode: number;
    /** The key went to a text field, so it belongs to the text. */
    inEditable: boolean;
}

export type BoardKeyIntent =
    | { type: 'undo' }
    | { type: 'redo' }
    | { type: 'zoomIn' }
    | { type: 'zoomOut' }
    | { type: 'delete' }
    | { type: 'escape' }
    | { type: 'enter' }
    /** The keys 1 to 4 choose the colour, since the colour bar near an item cannot be reached by Tab. */
    | { type: 'color'; index: number }
    | { type: 'arrow'; dx: number; dy: number };

export const NUDGE = 5;
export const NUDGE_BIG = 20;

/** Safari and Chrome report a key pressed during composition as `isComposing`, or as keyCode 229 or key "Process". */
export const isComposingKey = (e: Pick<KeyLike, 'isComposing' | 'keyCode' | 'key'>): boolean => e.isComposing || e.keyCode === 229 || e.key === 'Process';

/** What a key does on the board. `null` means the board does nothing and the key goes on its way. */
export const boardKeyIntent = (e: KeyLike): BoardKeyIntent | null => {
    if (e.inEditable || isComposingKey(e)) return null;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    if (mod) {
        if (e.altKey) return null;
        const lower = k.toLowerCase();
        if (lower === 'z') return { type: e.shiftKey ? 'redo' : 'undo' };
        if (lower === 'y') return { type: 'redo' };
        return null;
    }
    if (e.altKey) return null;
    switch (k) {
        case '+':
        case '=':
            return { type: 'zoomIn' };
        case '-':
        case '\u2212':
            return { type: 'zoomOut' };
        case 'Delete':
        case 'Backspace':
            return { type: 'delete' };
        case 'Escape':
            return { type: 'escape' };
        case 'Enter':
            return { type: 'enter' };
    }
    if (k >= '1' && k <= '4') return { type: 'color', index: Number(k) - 1 };
    const step = e.shiftKey ? NUDGE_BIG : NUDGE;
    if (k === 'ArrowLeft') return { type: 'arrow', dx: -step, dy: 0 };
    if (k === 'ArrowRight') return { type: 'arrow', dx: step, dy: 0 };
    if (k === 'ArrowUp') return { type: 'arrow', dx: 0, dy: -step };
    if (k === 'ArrowDown') return { type: 'arrow', dx: 0, dy: step };
    return null;
};

/** What a key does inside the text of a learner's own note. Enter that belongs to a composition must not end the text. */
export const textEditKeyIntent = (e: Pick<KeyLike, 'key' | 'shiftKey' | 'isComposing' | 'keyCode'>): 'commit' | null => {
    if (isComposingKey(e)) return null;
    if (e.key === 'Escape') return 'commit';
    if (e.key === 'Enter' && !e.shiftKey) return 'commit';
    return null;
};

/** Where focus went when a note lost it. */
export type NoteEnd = { by: 'key' } | { by: 'blur'; focusWentTo: 'board' | 'other' | 'nothing' };

/**
 * Whether the board takes focus back when a note ends. From the keyboard (Enter, Escape) it does, so the person can
 * go on with the keys. When the person clicked another control, focus stays on that control. When the blur left focus
 * nowhere the answer is "if-idle": a click into a frame from another site (the video player) also reports nowhere,
 * and the player must keep the focus it was given, so the board takes focus only if nothing has it a moment later.
 */
export const focusAfterNoteEnds = (end: NoteEnd): 'now' | 'if-idle' | 'never' =>
    end.by === 'key' ? 'now' : end.focusWentTo === 'nothing' ? 'if-idle' : 'never';

/** True when nothing but the page itself holds focus. */
export const focusIsIdle = (active: Element | null): boolean => active === null || active.tagName === 'BODY' || active.tagName === 'HTML';
