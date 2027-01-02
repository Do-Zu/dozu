import type { StepQuestion } from '@/components/whiteboard-player/questions';
import type { Step as PlayerStep } from '@/components/whiteboard-player/types';
import type { BoardView, SavedBoard } from '@/components/whiteboard/types';
import type { BoardPassage } from '../utils/boardPassage.utils';

/** What the Local Service sends for a board (`apps/api/src/services/whiteboard/lessonBoard.service.ts`). */

export type LessonBoardSourceKind = 'video' | 'pdf';
export type BoardKind = 'term' | 'fits' | 'why' | 'use' | 'auto';
export type BoardLanguage = 'en' | 'vi';
export type AnswerVerdict = 'right' | 'partly' | 'not_yet';
export type ChatReason = 'term' | 'better_chat' | 'failed_checks';

export interface StoredAnswer {
    text: string;
    verdict: AnswerVerdict;
    /** `null` when the reply failed its checks twice: the page writes a plain pointer instead. */
    reply: string | null;
}

/** What goes into the box once the learner has filled it or asked for the answer. */
export interface AnswerReveal {
    title: string;
    idea: string[];
    /** The label of the lesson line that says it, such as `12:38` or `p. 4`. */
    at: string;
    quote: string;
}

export interface BoardSnapshot {
    boardId: number;
    passage: BoardPassage;
    kind: BoardKind;
    confusion: string;
    language: BoardLanguage;
    view: BoardView;
    learnerItems: SavedBoard | null;
    draft: string;
    answers: StoredAnswer[];
    shown: boolean;
    answer: AnswerReveal | null;
    /** Questions about this board, oldest first. They never enter the lesson chat. */
    messages: BoardMessage[];
    /** What is typed in the question box and not sent yet. */
    askDraft: string;
    objections: StoredObjection[];
    /** The board was judged too simple or wrong (F24: no review card). */
    doubted: boolean;
    /** The learner still disagrees after the tutor checked (F24). */
    stillDisagrees: boolean;
    step: string;
    updatedAt: string;
}

/** One side of a question about the board, as the Local Service keeps it. The tutor's text has no `[#id]` or `[show-answer]` mark. */
export interface BoardMessage {
    id: string;
    role: 'user' | 'tutor';
    text: string;
    /** For a question: the part it is about. */
    partId?: string;
    /** For an answer: the parts it lit. */
    lit?: string[];
    /** For an answer: the learner asked outright, so "Show the answer" comes beside it (F17). */
    offersAnswer?: boolean;
    /** The learner stopped the answer: what had arrived was kept. */
    stopped?: boolean;
    /** When the request started, in milliseconds. */
    sentAt: number;
}

export type ObjectionVerdict = 'supported' | 'too_simple' | 'wrong';

export interface StoredObjection {
    id: string;
    text: string;
    verdict: ObjectionVerdict;
    /** `null` when the reply failed its checks: the page writes a plain pointer. */
    reply: string | null;
    quote: string;
    at: string;
    /** What the board should say. Empty until the box is filled or shown: it could state the answer. */
    correction: string;
    afterAnswer: boolean;
    sentAt: number;
}

/** What the tutor is told about the learner's marks (F13). Never a drawing. `note` stands for a typed note in `linked`. */
export interface AskFacts {
    selectedPartId?: string;
    circled: string[];
    linked: [string, string][];
    notes: { text: string; near?: string }[];
}

export interface AskBody {
    /** Chosen here, so a question that is sent twice is kept once. */
    id: string;
    question: string;
    partId?: string;
    facts: AskFacts;
}

/** What the stream of an answer says, in order. Marks are already read: `text` has only places and `[general]`. */
export type AskEvent =
    | { type: 'text'; text: string }
    | { type: 'light'; partId: string }
    | { type: 'offer' }
    | { type: 'done'; message?: BoardMessage };

export interface ObjectionBody {
    id: string;
    objection: string;
}

export interface ObjectionResult {
    verdict: ObjectionVerdict;
    reply: string | null;
    quote: string;
    at: string;
    /** Empty while the box is empty. */
    correction: string;
}

/** `POST /topics/:topicId/board/explanations/stream`: the trial of the explaining board. */
export interface ExplainBody {
    passage: BoardPassage;
    kind: BoardKind;
    confusion?: string;
    language: BoardLanguage;
    /** `false`: the learner turned the questions off, so none are asked for. Absent or `true`: they are asked for. */
    questions?: boolean;
}

/**
 * What the stream of an explanation says, in order: the plan, each step once it has passed its checks, and the end. After the end
 * the same connection may carry the question of each step, one by one, and then closes.
 */
export type ExplainEvent =
    | { type: 'plan'; title: string; steps: string[] }
    | { type: 'step'; index: number; step: PlayerStep }
    | { type: 'done'; outcome: 'complete' | 'words'; steps: number }
    | { type: 'question'; index: number; question: StepQuestion };

/** `GET /topics/:topicId/board`. */
export interface BoardOverview {
    available: boolean;
    sourceKind: LessonBoardSourceKind | null;
    providerReady: boolean;
    board: BoardSnapshot | null;
}

export type MakeOutcome =
    | { outcome: 'board'; board: BoardSnapshot }
    | { outcome: 'chat'; reason: ChatReason }
    | { outcome: 'needs_screen' };

export interface MakeBoardBody {
    passage: BoardPassage;
    kind: BoardKind;
    confusion?: string;
    screenNote?: string;
    ignoreScreen?: boolean;
    makeAnyway?: boolean;
    replace?: boolean;
    language: BoardLanguage;
}

export interface AnswerResult {
    verdict: AnswerVerdict;
    reply: string | null;
    tries: number;
    answer: AnswerReveal | null;
}

export interface SaveBoardBody {
    learnerItems?: SavedBoard;
    draft?: string;
    askDraft?: string;
    stillDisagrees?: boolean;
}

/** A failed request, in the words and codes the Local Service gave. */
export class LessonBoardRequestError extends Error {
    constructor(
        message: string,
        readonly status?: number,
        readonly errorCode?: string,
    ) {
        super(message);
        this.name = 'LessonBoardRequestError';
    }
}
