/** Whether any of the line shows in the box it scrolls in. */
function isInView(row: HTMLElement): boolean {
    const box = row.parentElement?.getBoundingClientRect();
    const line = row.getBoundingClientRect();
    return !box || (line.bottom > box.top && line.top < box.bottom);
}

/**
 * The start times of the first and last transcript line a selection has words in. A drag can end outside every line
 * (beside the transcript, or in its header), so the lines the selection covers are read, not the places it starts and
 * ends at. The browser then selects on to the start or end of the transcript, so a line scrolled out of view counts
 * only when the selection starts or ends in it. Both are null when there is no such line.
 */
export function lineTimesOfRange(root: ParentNode, range: Range): { from: number | null; to: number | null } {
    const times: number[] = [];
    root.querySelectorAll<HTMLElement>('[data-start-time]').forEach((row) => {
        // the words of the line, without the time shown above them
        const words = row.querySelector('p') ?? row;
        if (!range.intersectsNode(words)) return;
        const inside = range.cloneRange();
        inside.selectNodeContents(words);
        if (inside.compareBoundaryPoints(range.START_TO_START, range) < 0)
            inside.setStart(range.startContainer, range.startOffset);
        if (inside.compareBoundaryPoints(range.END_TO_END, range) > 0)
            inside.setEnd(range.endContainer, range.endOffset);
        const time = parseFloat(row.getAttribute('data-start-time') ?? '');
        if (!inside.toString().trim() || Number.isNaN(time)) return;
        if (row.contains(range.startContainer) || row.contains(range.endContainer) || isInView(row)) times.push(time);
    });
    return { from: times[0] ?? null, to: times[times.length - 1] ?? null };
}
