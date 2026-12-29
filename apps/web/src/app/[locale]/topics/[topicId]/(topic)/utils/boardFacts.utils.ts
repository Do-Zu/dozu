import { getBoardFacts } from '@/components/whiteboard/facts';
import { distanceToRect } from '@/components/whiteboard/geometry';
import { layoutBoard, partRects } from '@/components/whiteboard/layout';
import type { BoardView, LearnerItem, Point } from '@/components/whiteboard/types';
import type { AskFacts } from '../types/lessonBoard.type';

/** The most notes that go with a question, and the nearest part a note counts as "near". */
export const MAX_NOTES = 10;
export const NOTE_NEAR_DISTANCE = 120;

/**
 * What the tutor is told about the learner's marks with a question (F13): the selected part, which parts are circled,
 * what is linked, and the notes typed on the board. Facts, never the drawing and never a picture. Handwriting (marker
 * strokes) is not read, so it is not sent as text.
 */
export function askFactsOf(
    view: BoardView,
    board: { items: readonly LearnerItem[]; moved: Record<string, Point>; selectedId: string | null },
    scopePartId?: string | null,
): AskFacts {
    const rects = partRects(layoutBoard(view), board.moved);
    const { circled, links } = getBoardFacts(board.items, rects);
    const partIds = new Set(view.parts.map((part) => part.id));
    const ref = (thing: (typeof links)[number]['from']) => (thing.kind === 'part' ? thing.id : 'note');

    const notes = board.items
        .flatMap((item) => (item.kind === 'text' && item.text.trim() ? [item] : []))
        .slice(0, MAX_NOTES)
        .map((item) => {
            const at: Point = { x: item.x, y: item.y };
            let near: { id: string; distance: number } | null = null;
            for (const { id, rect } of rects) {
                const distance = distanceToRect(at, rect);
                if (distance <= NOTE_NEAR_DISTANCE && (!near || distance < near.distance)) near = { id, distance };
            }
            return near ? { text: item.text, near: near.id } : { text: item.text };
        });

    const selected = scopePartId ?? (board.selectedId && partIds.has(board.selectedId) ? board.selectedId : undefined);
    return {
        ...(selected && partIds.has(selected) ? { selectedPartId: selected } : {}),
        circled,
        linked: links.map(({ from, to }): [string, string] => [ref(from), ref(to)]),
        notes,
    };
}

