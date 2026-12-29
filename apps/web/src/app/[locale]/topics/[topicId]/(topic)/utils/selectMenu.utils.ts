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
