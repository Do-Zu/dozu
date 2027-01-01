import db, { Transaction } from '@/libs/drizzleClient.lib';
import { flashcardsTable, itemSpacedRepetitionTrackingTable, topicsTable } from '@/models';
import { ICreateTopicService, IUpdateTopicService } from '@/services/topic/topic.service';
import { IFlashcardCounts, ITopic } from '@/types/topic/topic.type';
import { safeDestructure } from '@/utils/common';
import { and, eq, sql } from 'drizzle-orm';

export type ICreateTopicRepo = ICreateTopicService & { userId: number };
export type IUpdateTopicRepo = IUpdateTopicService;

class TopicRepo {
    public async getTopicById(topicId: number): Promise<ITopic | undefined> {
        let [topic]: ITopic[] = await db
            .select({
                topicId: topicsTable.topicId,
                userId: topicsTable.userId,
                name: topicsTable.name,
                description: topicsTable.description,
                imageUrl: topicsTable.imageUrl,
                createdAt: topicsTable.createdAt,
            })
            .from(topicsTable)
            .where(eq(topicsTable.topicId, topicId));

        return topic;
    }

    public async getTopic({
        topicId,
    }: {
        userId: number;
        topicId: number;
        dueDate: string;
    }): Promise<ITopic | undefined> {
        const [topic]: ITopic[] = await db
            .select({
                topicId: topicsTable.topicId,
                userId: topicsTable.userId,
                name: topicsTable.name,
                description: topicsTable.description,
                imageUrl: topicsTable.imageUrl,
                createdAt: topicsTable.createdAt,
            })
            .from(topicsTable)
            .where(eq(topicsTable.topicId, topicId));

        return topic;
    }

    public async getStatisticFlashcard({
        userId,
        topicId,
        dueDate,
    }: {
        userId: number;
        topicId: number;
        dueDate: string;
    }): Promise<IFlashcardCounts> {
        const [result] = await db
            .select({
                flashcardCounts: {
                    total: sql<number>`CAST(COUNT(*) AS INT)`.as('total'),
                    review: sql<number>`CAST(COUNT(CASE WHEN flashcards.flashcard_id IS NOT NULL AND item_spaced_repetition_tracking.next_review <= ${dueDate} AND item_spaced_repetition_tracking.status = 'review' THEN 1 END) AS INT)`.as(
                        'review'
                    ),
                    new: sql<number>`CAST(COUNT(CASE WHEN flashcards.flashcard_id IS NOT NULL AND item_spaced_repetition_tracking.status = 'new' THEN 1 END) AS INT)`.as(
                        'new'
                    ),
                    learning:
                        sql<number>`CAST(COUNT(CASE WHEN flashcards.flashcard_id IS NOT NULL AND item_spaced_repetition_tracking.next_review <= ${dueDate} AND item_spaced_repetition_tracking.status IN ('learning', 'relearning') THEN 1 END) AS INT)`.as(
                            `learning`
                        ),
                },
            })
            .from(flashcardsTable)
            .leftJoin(
                itemSpacedRepetitionTrackingTable,
                and(
                    eq(itemSpacedRepetitionTrackingTable.userId, userId),
                    eq(flashcardsTable.flashcardId, itemSpacedRepetitionTrackingTable.itemId),
                    eq(itemSpacedRepetitionTrackingTable.type, 'flashcard')
                )
            )
            .where(eq(flashcardsTable.topicId, topicId))
            .groupBy(flashcardsTable.topicId);

        const { flashcardCounts } = safeDestructure(result);

        return flashcardCounts;
    }

    public async getTopicsForUser(userId: number, dueDate: string): Promise<ITopic[]> {
        const topics: ITopic[] = await db
            .select({
                topicId: topicsTable.topicId,
                userId: topicsTable.userId,
                name: topicsTable.name,
                description: topicsTable.description,
                imageUrl: topicsTable.imageUrl,
                createdAt: topicsTable.createdAt,
                flashcardCounts: {
                    total: sql<number>`CAST(COUNT(CASE WHEN flashcards.flashcard_id IS NOT NULL THEN 1 END) AS INT)`.as(
                        'total'
                    ),
                    review: sql<number>`CAST(COUNT(CASE WHEN flashcards.flashcard_id IS NOT NULL AND item_spaced_repetition_tracking.next_review <= ${dueDate} AND item_spaced_repetition_tracking.status = 'review' THEN 1 END) AS INT)`.as(
                        'review'
                    ),
                    new: sql<number>`CAST(COUNT(CASE WHEN flashcards.flashcard_id IS NOT NULL AND item_spaced_repetition_tracking.status = 'new' THEN 1 END) AS INT)`.as(
                        'new'
                    ),
                    learning:
                        sql<number>`CAST(COUNT(CASE WHEN flashcards.flashcard_id IS NOT NULL AND item_spaced_repetition_tracking.next_review <= ${dueDate} AND item_spaced_repetition_tracking.status IN ('learning', 'relearning') THEN 1 END) AS INT)`.as(
                            `learning`
                        ),
                },
            })
            .from(topicsTable)
            // some topics don't have a single flashcard, so using left join to get that topics
            .leftJoin(flashcardsTable, eq(flashcardsTable.topicId, topicsTable.topicId))
            // flashcard and question ids overlap, so the type is part of what a tracking row points at
            .leftJoin(
                itemSpacedRepetitionTrackingTable,
                and(
                    eq(itemSpacedRepetitionTrackingTable.userId, userId),
                    eq(itemSpacedRepetitionTrackingTable.itemId, flashcardsTable.flashcardId),
                    eq(itemSpacedRepetitionTrackingTable.type, 'flashcard')
                )
            )
            .where(eq(topicsTable.userId, userId))
            .groupBy(topicsTable.topicId);

        return topics;
    }

    public async createTopicForUser(topic: ICreateTopicRepo): Promise<ITopic> {
        const [result] = await db.insert(topicsTable).values(topic).returning({
            topicId: topicsTable.topicId,
            name: topicsTable.name,
            description: topicsTable.description,
            imageUrl: topicsTable.imageUrl,
            createdAt: topicsTable.createdAt,
        });

        return result;
    }

    public async updateTopicById(topicId: number, topic: IUpdateTopicRepo): Promise<ITopic> {
        const [result] = await db.update(topicsTable).set(topic).where(eq(topicsTable.topicId, topicId)).returning({
            topicId: topicsTable.topicId,
            name: topicsTable.name,
            description: topicsTable.description,
            imageUrl: topicsTable.imageUrl,
            createdAt: topicsTable.createdAt,
        });
        return result;
    }

    public async deleteTopicById(topicId: number, tx?: Transaction): Promise<void> {
        const executor = tx ?? db;
        await executor.delete(topicsTable).where(eq(topicsTable.topicId, topicId));
    }

    public async getUserIdOfTopic(topicId: number): Promise<{ userId: number }> {
        const [result] = await db
            .select({
                userId: topicsTable.userId,
            })
            .from(topicsTable)
            .where(eq(topicsTable.topicId, topicId));
        if (!result) {
            throw new Error(`Topic with id ${topicId} not found`);
        }
        return result;
    }
}

export default new TopicRepo();
