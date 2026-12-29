import { and, eq } from 'drizzle-orm';
import db from '@/libs/drizzleClient.lib';
import {
    LESSON_BOARD_FORMAT,
    lessonBoardsTable,
    type LessonBoardStep,
    type TypeSelectLessonBoard,
} from '@/models/whiteboard/lessonBoard.model';

/** One lesson's board. */
export interface LessonBoardKey {
    userId: number;
    topicId: number;
}

export type LessonBoardRow = TypeSelectLessonBoard;

export interface NewLessonBoard {
    passage: unknown;
    kind: string;
    confusion: string;
    board: unknown;
    learnerItems: unknown;
    progress: unknown;
}

export interface LessonBoardChange {
    learnerItems?: unknown;
    progress?: unknown;
    /** The questions and answers about the board. */
    messages?: unknown;
    step?: LessonBoardStep;
}

const ofLesson = ({ userId, topicId }: LessonBoardKey) =>
    and(eq(lessonBoardsTable.userId, userId), eq(lessonBoardsTable.topicId, topicId));

/** The unfinished board of the lesson. A board in a format this version does not write is deleted, never guessed at. */
export const findLessonBoard = async (key: LessonBoardKey): Promise<LessonBoardRow | undefined> => {
    const [row] = await db.select().from(lessonBoardsTable).where(ofLesson(key)).limit(1);
    if (row && row.format !== LESSON_BOARD_FORMAT) {
        await db.delete(lessonBoardsTable).where(eq(lessonBoardsTable.boardId, row.boardId));
        return undefined;
    }
    return row;
};

/** Puts a new board in place of the lesson's old one, in one transaction: a failure keeps the old board. */
export const replaceLessonBoard = async (key: LessonBoardKey, board: NewLessonBoard): Promise<LessonBoardRow> =>
    db.transaction(async tx => {
        await tx.delete(lessonBoardsTable).where(ofLesson(key));
        const [row] = await tx
            .insert(lessonBoardsTable)
            .values({ ...key, ...board, format: LESSON_BOARD_FORMAT, step: 'board' })
            .returning();
        return row;
    });

/**
 * Changes one board, if it is still the one the caller read. The change is worked out from the row as it is when the
 * write happens, under a lock, never from a copy read before a request to the provider: a check that finishes late
 * must not undo "Show the answer" or a draft saved while it ran. Returning nothing from `change` writes nothing.
 */
export const modifyLessonBoard = async (
    key: LessonBoardKey,
    boardId: number,
    change: (row: LessonBoardRow) => LessonBoardChange | undefined
): Promise<LessonBoardRow | undefined> =>
    db.transaction(async tx => {
        const [row] = await tx
            .select()
            .from(lessonBoardsTable)
            .where(and(ofLesson(key), eq(lessonBoardsTable.boardId, boardId)))
            .limit(1)
            .for('update');
        if (!row) return undefined;
        const changed = change(row);
        if (!changed) return row;
        const [saved] = await tx
            .update(lessonBoardsTable)
            .set({ ...changed, updatedAt: new Date() })
            .where(eq(lessonBoardsTable.boardId, boardId))
            .returning();
        return saved;
    });

export const deleteLessonBoard = async (key: LessonBoardKey): Promise<void> => {
    await db.delete(lessonBoardsTable).where(ofLesson(key));
};
