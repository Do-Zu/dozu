/**
 * The start times of the first and last transcript line a selection has words in. A drag can end outside every line
 * (beside the transcript, or in its header), so the lines the selection covers are read, not the places it starts and
 * ends at. Both are null when it has words in no line.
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
        if (inside.toString().trim() && !Number.isNaN(time)) times.push(time);
    });
    return { from: times[0] ?? null, to: times[times.length - 1] ?? null };
}
