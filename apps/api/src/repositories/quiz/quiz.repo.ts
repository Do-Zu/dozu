import db, { type Transaction } from '@/libs/drizzleClient.lib';
import { questionsTable } from '@/models/quiz/question.model';
import { itemSpacedRepetitionTrackingTable } from '@/models/tracking/itemSpacedRepetitionTracking.model';
import { questionResultTable } from '@/models/quiz/questionResult.model';
import { quizResultTable } from '@/models/quiz/quizResult.model';
import { quizzesTable } from '@/models/quiz/quiz.model';
import { eq, and, lte, lt, gte, sql, desc, count, isNotNull } from 'drizzle-orm';
import { startOfDay } from 'date-fns';

const questionSelect = {
    questionId: questionsTable.questionId,
    topicId: questionsTable.topicId,
    questionText: questionsTable.questionText,
    choices: questionsTable.choices,
    correctIndex: questionsTable.correctIndex,
    questionType: questionsTable.questionType,
    explain: questionsTable.explain,
    hint: questionsTable.hint,
    createdAt: questionsTable.createdAt,
};

/**
 * Weak: often missed and not yet right twice in a row. The factor alone is not enough, since a plain right answer
 * (quality 4) leaves it unchanged, so a question could never stop being weak.
 */
const weakCondition = and(
    lt(itemSpacedRepetitionTrackingTable.easinessFactor, '2.0'),
    lt(itemSpacedRepetitionTrackingTable.repetitionNumber, 2)
)!;
class QuizRepo {
    async getInitialQuiz(topicId: number) {
        return db.select().from(questionsTable).where(eq(questionsTable.topicId, topicId));
    }

    /**
     * Every question of the topic with the Learner's tracking of it (`status` is null for one never answered), in one
     * query, so that the counts and the chosen questions of each quiz type cannot disagree.
     */
    async getLessonQuestions(topicId: number, userId: number, now: Date) {
        const tracking = itemSpacedRepetitionTrackingTable;
        return db
            .select({
                question: questionSelect,
                status: tracking.status,
                nextReview: tracking.nextReview,
                isDue: sql<boolean | null>`${lte(tracking.nextReview, now.toISOString())}`,
                isWeak: sql<boolean | null>`${weakCondition}`,
                // The day is the Learner's, so it starts at local midnight.
                answeredToday: sql<boolean | null>`${gte(tracking.lastReviewed, startOfDay(now).toISOString())}`,
            })
            .from(questionsTable)
            .leftJoin(
                tracking,
                and(
                    eq(tracking.itemId, questionsTable.questionId),
                    eq(tracking.userId, userId),
                    eq(tracking.type, 'question')
                )
            )
            .where(eq(questionsTable.topicId, topicId));
    }

    /**
     * The quiz with this client key, created if there is none, and locked until the transaction ends so that the
     * answers of one quiz are counted one at a time. Two first answers racing each other get the same quiz.
     */
    async findOrCreateQuizByKey(tx: Transaction, quiz: typeof quizzesTable.$inferInsert & { clientKey: string }) {
        await tx.insert(quizzesTable).values(quiz).onConflictDoNothing({ target: quizzesTable.clientKey });
        const [found] = await tx
            .select()
            .from(quizzesTable)
            .where(eq(quizzesTable.clientKey, quiz.clientKey))
            .for('update');
        return found;
    }

    async findOrCreateQuizResult(tx: Transaction, quizId: number, userId: number, questionsCount: number) {
        const [found] = await tx
            .select()
            .from(quizResultTable)
            .where(and(eq(quizResultTable.quizId, quizId), eq(quizResultTable.userId, userId)));
        if (found) return found;

        const [created] = await tx
            .insert(quizResultTable)
            .values({ quizId, userId, questionsCount, correctAnswersCount: 0, timeReviewed: new Date() })
            .returning();
        return created;
    }

    /** The questions this quiz already has an answer for. */
    async getAnswers(tx: Transaction, quizId: number, userId: number) {
        return tx
            .select({ questionId: questionResultTable.questionId, correct: questionResultTable.correct })
            .from(questionResultTable)
            .where(and(eq(questionResultTable.quizId, quizId), eq(questionResultTable.userId, userId)));
    }

    async addAnswer(tx: Transaction, answer: typeof questionResultTable.$inferInsert) {
        await tx.insert(questionResultTable).values(answer);
    }

    async updateQuizResult(tx: Transaction, quizResultId: number, data: Partial<typeof quizResultTable.$inferInsert>) {
        await tx.update(quizResultTable).set(data).where(eq(quizResultTable.quizResultId, quizResultId));
    }

    async isQuestionInTopic(tx: Transaction, questionId: number, topicId: number): Promise<boolean> {
        const [found] = await tx
            .select({ questionId: questionsTable.questionId })
            .from(questionsTable)
            .where(and(eq(questionsTable.questionId, questionId), eq(questionsTable.topicId, topicId)));
        return !!found;
    }

    async getQuizHistoryByTopic(topicId: number, userId: number) {
        return await db
            .select({
                quizResultId: quizResultTable.quizResultId,
                quizId: quizzesTable.quizId,
                name: quizzesTable.name,
                type: quizzesTable.type,
                correctAnswersCount: quizResultTable.correctAnswersCount,
                questionsCount: quizResultTable.questionsCount,
                answeredCount: count(questionResultTable.questionId),
                timeReviewed: quizResultTable.timeReviewed,
                finishedAt: quizResultTable.finishedAt,
            })
            .from(quizResultTable)
            .innerJoin(quizzesTable, eq(quizResultTable.quizId, quizzesTable.quizId))
            .leftJoin(
                questionResultTable,
                and(
                    eq(questionResultTable.quizId, quizResultTable.quizId),
                    eq(questionResultTable.userId, quizResultTable.userId)
                )
            )
            .where(and(eq(quizzesTable.topicId, topicId), eq(quizResultTable.userId, userId)))
            .groupBy(quizResultTable.quizResultId, quizzesTable.quizId)
            .orderBy(desc(quizResultTable.timeReviewed));
    }

    async getQuizResultDetail(quizResultId: number) {
        // Join quiz_result, question_result, questions
        const rows = await db
            .select({
                quizResultId: quizResultTable.quizResultId,
                quizId: quizResultTable.quizId,
                name: quizzesTable.name,
                type: quizzesTable.type,
                correctAnswersCount: quizResultTable.correctAnswersCount,
                questionsCount: quizResultTable.questionsCount,
                timeReviewed: quizResultTable.timeReviewed,
                finishedAt: quizResultTable.finishedAt,
                questionId: questionsTable.questionId,
                questionText: questionsTable.questionText,
                choices: questionsTable.choices,
                correctIndex: questionsTable.correctIndex,
                questionType: questionsTable.questionType,
                explain: questionsTable.explain,
                userAnswerCorrect: questionResultTable.correct,
                userAnswerIndex: questionResultTable.userAnswerIndex,
                userAnswerText: questionResultTable.userAnswerText,
            })
            .from(quizResultTable)
            .innerJoin(quizzesTable, eq(quizResultTable.quizId, quizzesTable.quizId))
            .innerJoin(questionResultTable, eq(quizResultTable.quizId, questionResultTable.quizId))
            .innerJoin(questionsTable, eq(questionResultTable.questionId, questionsTable.questionId))
            .where(eq(quizResultTable.quizResultId, quizResultId));

        if (!rows.length) return null;

        const { quizId, name, type, correctAnswersCount, questionsCount, timeReviewed, finishedAt } = rows[0];

        const questions = rows.map(r => ({
            questionId: r.questionId,
            questionText: r.questionText,
            choices: r.choices,
            correctIndex: r.correctIndex,
            questionType: r.questionType,
            explain: r.explain,
            userAnswerCorrect: r.userAnswerCorrect,
            userAnswerIndex: r.userAnswerIndex,
            userAnswerText: r.userAnswerText,
        }));

        return {
            quizResultId,
            quizId,
            name,
            type,
            correctAnswersCount,
            questionsCount,
            answeredCount: questions.length, // one row per answer
            timeReviewed,
            finishedAt,
            questions,
        };
    }

    async getQuizStatistics(topicId: number) {
        const result = await db
            .select({
                correctAnswersCount: quizResultTable.correctAnswersCount,
                questionsCount: quizResultTable.questionsCount,
            })
            .from(quizResultTable)
            .innerJoin(quizzesTable, eq(quizResultTable.quizId, quizzesTable.quizId))
            .where(and(eq(quizzesTable.topicId, topicId), isNotNull(quizResultTable.finishedAt)));

        const totalQuizzes = result.length;
        if (totalQuizzes === 0) {
            return {
                totalQuizzes: 0,
                averageScore: 0,
                perfectScoreCount: 0,
                averageQuestionsPerQuiz: 0,
            };
        }

        let totalCorrect = 0;
        let totalQuestions = 0;
        let perfectScoreCount = 0;

        for (const r of result) {
            totalCorrect += r.correctAnswersCount ?? 0;
            totalQuestions += r.questionsCount ?? 0;
            if (r.correctAnswersCount === r.questionsCount) {
                perfectScoreCount++;
            }
        }

        const averageScore = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;

        const averageQuestionsPerQuiz = totalQuizzes > 0 ? Math.round(totalQuestions / totalQuizzes) : 0;

        return {
            totalQuizzes,
            averageScore,
            perfectScoreCount,
            averageQuestionsPerQuiz,
        };
    }
}

export const quizRepo = new QuizRepo();
