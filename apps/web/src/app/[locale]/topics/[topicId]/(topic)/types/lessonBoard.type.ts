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
    step: string;
    updatedAt: string;
}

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
