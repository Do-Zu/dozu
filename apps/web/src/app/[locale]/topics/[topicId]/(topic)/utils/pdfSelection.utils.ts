import type { PagePiece } from './boardPassage.utils';

/**
 * The words a selection has on each PDF page it touches, in page order. The viewer marks every page it draws with
 * `data-page-number`, and a selection can start on one and run onto the next. Empty when the selection is not in a page.
 */
export function pagePiecesOfRange(root: ParentNode, range: Range): PagePiece[] {
    const pieces: PagePiece[] = [];
    root.querySelectorAll<HTMLElement>('[data-page-number]').forEach((element) => {
        const page = Number(element.getAttribute('data-page-number'));
        if (!Number.isInteger(page) || page < 1 || !range.intersectsNode(element)) return;
        // the part of the selection inside this page
        const inside = document.createRange();
        inside.selectNodeContents(element);
        if (inside.compareBoundaryPoints(Range.START_TO_START, range) < 0)
            inside.setStart(range.startContainer, range.startOffset);
        if (inside.compareBoundaryPoints(Range.END_TO_END, range) > 0)
            inside.setEnd(range.endContainer, range.endOffset);
        // the text layer is one span per line, so the text of a range has no space between lines: one is put between the pieces
        const walker = document.createTreeWalker(inside.cloneContents(), NodeFilter.SHOW_TEXT);
        const parts: string[] = [];
        while (walker.nextNode()) parts.push(walker.currentNode.nodeValue ?? '');
        const text = parts.join(' ');
        if (text.trim()) pieces.push({ page, text });
    });
    return pieces.sort((a, b) => a.page - b.page);
}
