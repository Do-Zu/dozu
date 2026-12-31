/**
 * The text of an explaining session as the player reads it (docs/whiteboard-guided-session.md, "What the board can do").
 * It follows the format the AI writes (apps/api/scripts/whiteboard-eval/explain/format.ts, on the branch of the AI
 * test): a title, steps, and for each step its sentences. A sentence has the words to say, where they come from and
 * the moves that go with them. Moves are data: nothing in the player knows what a session is about.
 *
 * Three differences from the AI's format, all for the player: a sentence has a list of moves (none, one or several),
 * because a sentence may leave the board as it is; a picture move may carry the picture itself (`image`), which the
 * player cannot look up; and a search move may say that it happens `inside` a box placed before it, as the canvas draws it.
 * (Without `inside` the things looked through stand in a strip of their own.)
 */

export const SHAPES = ['box', 'circle', 'oval', 'diamond', 'cylinder', 'cloud', 'person', 'document', 'icon'] as const;
export const WRITE_KINDS = ['words', 'numbers', 'formula'] as const;
export const PICTURE_KINDS = ['photo', 'map', 'artwork', 'diagram'] as const;
export const MOVE_TYPES = ['place', 'connect', 'send', 'search', 'keep', 'compare', 'write', 'mark', 'picture'] as const;
export const LICENCES = ['public-domain', 'cc0', 'cc-by', 'cc-by-sa'] as const;

export type Shape = (typeof SHAPES)[number];
export type WriteKind = (typeof WRITE_KINDS)[number];
export type PictureKind = (typeof PICTURE_KINDS)[number];
export type MoveType = (typeof MOVE_TYPES)[number];
export type Licence = (typeof LICENCES)[number];

/** A new thing on the board, as a shape or an icon with a name. */
export interface PlaceMove {
    type: 'place';
    /** A new id for the thing. */
    id: string;
    /** One of `SHAPES`. Anything else is drawn as a box. */
    shape: string;
    /** The name of the icon, when the shape is `icon`. */
    icon?: string;
    name: string;
}

/** A labelled arrow between two things. */
export interface ConnectMove {
    type: 'connect';
    from: string;
    to: string;
    label: string;
    /** The whole short statement the arrow makes. For whoever writes the session: the learner never sees it. */
    reads: string;
}

/** Something travelling from one thing to another. */
export interface SendMove {
    type: 'send';
    from: string;
    to: string;
    what: string;
}

/** Looking through several things until one fits. */
export interface SearchMove {
    type: 'search';
    /** The things looked through, in order. */
    through: string[];
    /** The one that fits; empty when none does. */
    found: string;
    /**
     * Player only: the id or name of a box (`place` with shape `box`) placed before this move. The things looked through
     * are then drawn inside it, and the box is laid out from the start with room for them. Without it they stand in a strip.
     */
    inside?: string;
}

/** Which things stay and which go. Things are named by id or by their name on the board. */
export interface KeepMove {
    type: 'keep';
    stay: string[];
    go: string[];
}

/** Two things side by side on one point. */
export interface CompareMove {
    type: 'compare';
    a: string;
    b: string;
    /** The one point they are compared on. */
    on: string;
    aShows: string;
    bShows: string;
}

/** Words, numbers or a formula. */
export interface WriteMove {
    type: 'write';
    /** A new id for the written text. */
    id: string;
    text: string;
    as: WriteKind;
}

/** A highlighter over words already written. */
export interface MarkMove {
    type: 'mark';
    /** The id (or name) of the text, or of one side of a comparison. */
    id: string;
    words: string;
}

/** A picture the player has: where it is, who made it and under what licence. */
export interface PictureImage {
    src: string;
    /** What a person who cannot see it needs to know. */
    alt: string;
    /** A line under the title: what to notice. */
    note: string;
    maker: string;
    licence: Licence;
}

/** A photo, map or artwork. It opens large, then shrinks into its place. Without `image` it is drawn instead. */
export interface PictureMove {
    type: 'picture';
    /** What it is a picture of: its title, and the name later moves use for it. */
    of: string;
    /** Two to five search words (for the step that looks pictures up; the player does not search). */
    words: string[];
    /** What the picture must show. */
    shows: string;
    kind: PictureKind;
    image?: PictureImage;
}

export type Move = PlaceMove | ConnectMove | SendMove | SearchMove | KeepMove | CompareMove | WriteMove | MarkMove | PictureMove;

export interface Sentence {
    /** The words to say. */
    say: string;
    /** `lesson`: the lesson says it, and `at` shows where. `added`: the AI adds it. */
    source: 'lesson' | 'added';
    /** A video time such as `12:24`, or a PDF page such as `p. 4`. Empty for `added`. */
    at: string;
    /** What may happen on the board while the sentence is told, in order. May be empty. */
    moves: Move[];
}

export interface Step {
    name: string;
    sentences: Sentence[];
}

export interface Session {
    title: string;
    steps: Step[];
}

/** A line of the lesson, for the column beside the board. */
export interface LessonLine {
    at: string;
    text: string;
}
