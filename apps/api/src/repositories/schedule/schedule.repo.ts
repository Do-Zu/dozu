// import logger from '@/utils/logger';

import db from '@/libs/drizzleClient.lib';
import { and, asc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import {
    flashcardsTable,
    itemSpacedRepetitionTrackingTable,
    questionsTable,
    schedulesTable,
    topicsTable,
} from '@/models';
import { ItemTrackingWithTopic, IScheduleSession } from '@/services/schedule/types/schedule.index';

/**
 * Repository for Schedule data access operations
 */
class ScheduleRepository {
    private readonly LIMIT_ITEM_TRACKING = 400;

    /**
     * Retrieves a list of item tracking records for a user within a specified week.
     * This method fetches the item tracking data along with associated topic details.
     *
     * @param userId - The ID of the user whose item tracking records are to be fetched.
     * @param fromDate - The start date of the week in ISO format (YYYY-MM-DD).
     * @param toDate - The end date of the week in ISO format (YYYY-MM-DD).
     * @returns A promise that resolves to an array of ItemTrackingWithTopic objects.
     */
    async getListItemTrackingByUserIdInWeek(
        userId: number,
        fromDate: string,
        toDate: string
    ): Promise<ItemTrackingWithTopic[]> {
        const result = await db
            .select({
                itemId: itemSpacedRepetitionTrackingTable.itemId,
                userId: itemSpacedRepetitionTrackingTable.userId,
                topicId: itemSpacedRepetitionTrackingTable.topicId,
                type: itemSpacedRepetitionTrackingTable.type,
                createdAt: itemSpacedRepetitionTrackingTable.createdAt,
                repetitionNumber: itemSpacedRepetitionTrackingTable.repetitionNumber,
                easinessFactor: itemSpacedRepetitionTrackingTable.easinessFactor,
                reviewInterval: itemSpacedRepetitionTrackingTable.reviewInterval,
                lastReviewed: itemSpacedRepetitionTrackingTable.lastReviewed,
                nextReview: itemSpacedRepetitionTrackingTable.nextReview,
                status: itemSpacedRepetitionTrackingTable.status,
                topicTitle: topicsTable.name,
                topicDescription: topicsTable.description,
                // Deleting a card or question leaves its tracking behind.
                itemDeleted: sql<boolean>`${flashcardsTable.flashcardId} is null and ${questionsTable.questionId} is null`,
            })
            .from(itemSpacedRepetitionTrackingTable)
            .leftJoin(topicsTable, eq(itemSpacedRepetitionTrackingTable.topicId, topicsTable.topicId))
            .leftJoin(
                flashcardsTable,
                and(
                    eq(itemSpacedRepetitionTrackingTable.type, 'flashcard'),
                    eq(flashcardsTable.flashcardId, itemSpacedRepetitionTrackingTable.itemId)
                )
            )
            .leftJoin(
                questionsTable,
                and(
                    eq(itemSpacedRepetitionTrackingTable.type, 'question'),
                    eq(questionsTable.questionId, itemSpacedRepetitionTrackingTable.itemId)
                )
            )
            .where(
                and(
                    eq(itemSpacedRepetitionTrackingTable.userId, userId),
                    and(
                        gte(itemSpacedRepetitionTrackingTable.nextReview, fromDate),
                        lt(itemSpacedRepetitionTrackingTable.nextReview, toDate)
                    )
                )
            );

        return result;
    }

    /** The Learner's saved sessions that start in [from, until), with their topic's current name and description. */
    async getSavedSessions(userId: number, from: Date, until: Date) {
        return db
            .select({
                topicId: schedulesTable.topicId,
                type: schedulesTable.type,
                priority: schedulesTable.priority,
                amountItem: schedulesTable.amountItem,
                startTime: schedulesTable.startTime,
                endTime: schedulesTable.endTime,
                title: topicsTable.name,
                description: topicsTable.description,
            })
            .from(schedulesTable)
            .innerJoin(topicsTable, eq(schedulesTable.topicId, topicsTable.topicId))
            .where(
                and(
                    eq(topicsTable.userId, userId),
                    gte(schedulesTable.startTime, from),
                    lt(schedulesTable.startTime, until)
                )
            )
            .orderBy(asc(schedulesTable.startTime), asc(schedulesTable.id));
    }

    /**
     * Makes `sessions` the Learner's saved sessions of [from, until). A session of a topic that is not theirs (deleted
     * since the client loaded the week) is left out.
     */
    async replaceSavedSessions(userId: number, from: Date, until: Date, sessions: IScheduleSession[]): Promise<void> {
        await db.transaction(async tx => {
            const topics = await tx
                .select({ topicId: topicsTable.topicId })
                .from(topicsTable)
                .where(eq(topicsTable.userId, userId));
            const topicIds = topics.map(topic => topic.topicId);

            if (topicIds.length === 0) return;

            await tx
                .delete(schedulesTable)
                .where(
                    and(
                        inArray(schedulesTable.topicId, topicIds),
                        gte(schedulesTable.startTime, from),
                        lt(schedulesTable.startTime, until)
                    )
                );

            const rows = sessions.filter(session => topicIds.includes(session.topicId));

            if (rows.length > 0) {
                await tx.insert(schedulesTable).values(rows);
            }
        });
    }
}

export const scheduleRepo = new ScheduleRepository();
