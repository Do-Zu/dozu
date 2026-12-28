/** What the whiteboard needs to know about a board. The hidden idea and the lesson quotes stay with the service. */
export interface BoardPartView {
    id: string;
    title: string;
    /** A few words under the title. */
    note: string;
    /** `lesson`: the lesson says it, and `at` shows where. `added`: the AI adds it. */
    source: 'lesson' | 'added';
    /** A video time such as `12:24`, or a PDF page such as `p. 4`. */
    at: string;
}

export interface BoardView {
    shape: 'map' | 'steps';
    question: string;
    parts: BoardPartView[];
    links: { from: string; to: string; label: string }[];
    /** The one empty box. */
    slotPartId: string;
}

export interface Point {
    x: number;
    y: number;
}

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export const ITEM_COLORS = ['ink', 'blue', 'amber', 'green'] as const;
export type ItemColor = (typeof ITEM_COLORS)[number];

export type Tool = 'select' | 'text' | 'rect' | 'ellipse' | 'arrow' | 'marker' | 'eraser';

interface ItemBase {
    id: string;
    color: ItemColor;
}

export interface TextItem extends ItemBase {
    kind: 'text';
    x: number;
    y: number;
    text: string;
}

export interface ShapeItem extends ItemBase {
    kind: 'rect' | 'ellipse';
    /** Top left corner, with a positive width and height. */
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface ArrowItem extends ItemBase {
    kind: 'arrow';
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

export interface MarkerItem extends ItemBase {
    kind: 'marker';
    points: [number, number][];
}

/** Something the learner added. Positions are in board coordinates, so they do not depend on the zoom. */
export type LearnerItem = TextItem | ShapeItem | ArrowItem | MarkerItem;

/** An item before it has an id. */
export type LearnerItemDraft = LearnerItem extends infer T ? (T extends LearnerItem ? Omit<T, 'id'> : never) : never;

/**
 * What the board keeps for the learner: items and the parts they moved. Step 5 writes this as `learner_items`
 * (docs/lesson-whiteboard.md, "Data and session models"). `format` is the version of this shape.
 */
export interface SavedBoard {
    format: 1;
    items: LearnerItem[];
    moved: Record<string, Point>;
}

export interface PartRect {
    id: string;
    rect: Rect;
}

export type ThingRef = { kind: 'part'; id: string } | { kind: 'note'; id: string; text: string };

/** The facts about the learner's marks that go with a question (F13). The drawing itself is never sent. */
export interface BoardFacts {
    /** Ids of the parts that have a shape or a closed marker stroke around their centre. */
    circled: string[];
    links: { from: ThingRef; to: ThingRef }[];
}
