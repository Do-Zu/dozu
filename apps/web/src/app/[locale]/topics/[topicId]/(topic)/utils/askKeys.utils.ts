/** What a key does in the question box (and, for Enter, in the box for an objection). */
export interface KeyLike {
    key: string;
    shiftKey?: boolean;
    isComposing?: boolean;
    keyCode?: number;
}

/** An input method (Vietnamese Telex or VNI, for one) is still composing a character: its Enter and Esc belong to it. */
export const isComposingKey = (event: KeyLike): boolean => event.isComposing === true || event.keyCode === 229;

/**
 * Enter sends, Shift+Enter does not. Esc stops an answer that is coming; with none coming it does nothing, and it never
 * closes the board or clears what was typed. While an input method is composing, both do nothing.
 */
export function askKeyAction(event: KeyLike, answerComing: boolean): 'send' | 'stop' | 'none' {
    if (isComposingKey(event)) return 'none';
    if (event.key === 'Escape') return answerComing ? 'stop' : 'none';
    if (event.key === 'Enter' && !event.shiftKey) return 'send';
    return 'none';
}
