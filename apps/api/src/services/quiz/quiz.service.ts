import { quizRepo } from '@/repositories/quiz/quiz.repo';
import { QuizGenerateDto, QuizCreateDto, QuizNextDto, QuizAnswerDto, LessonQuizType } from '@/dtos/quiz/quiz.dto';
import { pickSmartMix } from '@/utils/quiz/smartMix';
import { applySM2ForQuestion } from '@/utils/quiz/quizSm2Helper';
import { fisherYatesShuffle } from '@/utils/quiz/shuffle';
import { IQuizResultPayload } from '@/types/quiz/quiz.type';
import { BadRequest } from '@/core/error';
import { ContentType } from '@/types/progress/progress.type';
import { progressService } from '@/services/progress/progress.service';
import pointsService from '@/services/gamification/points.service';
import db from '@/libs/drizzleClient.lib';

type LessonQuestion = Awaited<ReturnType<typeof quizRepo.getLessonQuestions>>[number];

/** Which questions each type selects. The Smart mix is put together from several of them. */
const inType: Record<Exclude<LessonQuizType, 'smart'>, (row: LessonQuestion) => boolean> = {
    all: () => true,
    new: row => row.status === null,
    learning: row => row.status === 'learning',
    review: row => row.status === 'review' && !!row.isDue,
    weak: row => !!row.isWeak,
    wrong: row => row.status === 'relearning',
    due: row => !!row.isDue,
};

/** The name stored on a quiz, which the history and other readers of `quizzes` show. */
const quizNames: Record<LessonQuizType, string> = {
    smart: 'Smart mix',
    all: 'All questions',
    new: 'New',
    learning: 'Learning',
    review: 'Review',
    weak: 'Weak',
    wrong: 'Wrong',
    due: 'Due questions',
};

const questionsOfType = (rows: LessonQuestion[], type: keyof typeof inType) =>
    rows.filter(inType[type]).map(row => row.question);

class QuizService {
    constructor() {}

    async getNextQuiz({ topicId, type, length }: QuizNextDto, userId: number) {
        const now = new Date();
        const rows = await quizRepo.getLessonQuestions(topicId, userId, now);

        let questions;
        if (type === 'smart') {
            // Without this, the next quiz would serve again what was just got wrong, and nothing would ever be left.
            const notToday = rows.filter(row => !row.answeredToday);
            questions = pickSmartMix(
                {
                    due: questionsOfType(rows, 'due'),
                    wrong: questionsOfType(notToday, 'wrong'),
                    weak: questionsOfType(notToday, 'weak'),
                    new: questionsOfType(rows, 'new'),
                },
                length
            );
        } else {
            questions = fisherYatesShuffle(questionsOfType(rows, type));
            if (type !== 'due' && length !== 'all') questions = questions.slice(0, length);
        }

        const upcoming = rows
            .filter(row => row.nextReview !== null && !row.isDue)
            .map(row => new Date(row.nextReview!).getTime());

        return {
            type,
            questions,
            hasQuestions: rows.length > 0,
            nextReview: upcoming.length ? new Date(Math.min(...upcoming)).toISOString() : null,
        };
    }

    async getLessonCounts(topicId: number, userId: number) {
        const rows = await quizRepo.getLessonQuestions(topicId, userId, new Date());
        const count = (type: keyof typeof inType) => rows.filter(inType[type]).length;

        return {
            all: count('all'),
            new: count('new'),
            learning: count('learning'),
            review: count('review'),
            weak: count('weak'),
            wrong: count('wrong'),
            due: count('due'),
        };
    }

    /** Saves one answer of a quiz, creating the quiz with the first. Sending an answer again changes nothing. */
    async saveAnswer(userId: number, { quizKey, topicId, type, questionsCount, answer }: QuizAnswerDto) {
        const saved = await db.transaction(async tx => {
            if (!(await quizRepo.isQuestionInTopic(tx, answer.questionId, topicId))) {
                throw new BadRequest('Question does not belong to the topic');
            }

            const quiz = await quizRepo.findOrCreateQuizByKey(tx, {
                topicId,
                type,
                name: quizNames[type],
                clientKey: quizKey,
            });
            if (quiz.topicId !== topicId) throw new BadRequest('The quiz key belongs to another topic');

            const result = await quizRepo.findOrCreateQuizResult(tx, quiz.quizId, userId, questionsCount);
            const reply = { quizId: quiz.quizId, quizResultId: result.quizResultId, finished: !!result.finishedAt };

            const answers = await quizRepo.getAnswers(tx, quiz.quizId, userId);
            if (answers.some(a => a.questionId === answer.questionId)) return { reply };
            if (result.finishedAt) throw new BadRequest('The quiz is already finished');

            await quizRepo.addAnswer(tx, {
                quizId: quiz.quizId,
                questionId: answer.questionId,
                userId,
                correct: answer.correct,
                userAnswerIndex: answer.userAnswerIndex,
                userAnswerText: answer.userAnswerText ?? null,
                answeredAt: new Date(),
            });

            const planned = result.questionsCount!;
            const correctAnswersCount = answers.filter(a => a.correct).length + (answer.correct ? 1 : 0);
            const finished = answers.length + 1 >= planned;
            await quizRepo.updateQuizResult(tx, result.quizResultId, { correctAnswersCount, timeReviewed: new Date() });
            await applySM2ForQuestion(tx, userId, answer.questionId, topicId, answer.correct, answer.confidence);
            if (finished) await quizRepo.updateQuizResult(tx, result.quizResultId, { finishedAt: new Date() });

            return {
                reply: { ...reply, finished },
                completed: finished ? { correctAnswersCount, totalQuestions: planned } : undefined,
            };
        });

        // Only the call that finished the quiz records it, and only once the answer is safely stored.
        if (saved.completed) {
            const { correctAnswersCount, totalQuestions } = saved.completed;
            await this.recordQuizCompletion(userId, topicId, saved.reply.quizId, correctAnswersCount, totalQuestions);
        }
        return saved.reply;
    }

    /** Lesson progress and points for a finished quiz. A failure here is logged, not passed on. */
    private async recordQuizCompletion(
        userId: number,
        topicId: number,
        quizId: number,
        correctAnswersCount: number,
        totalQuestions: number
    ) {
        const score = Math.round((correctAnswersCount / totalQuestions) * 100);

        // Create progress record for quiz completion
        try {
            await progressService.updateLearningProgress({
                userId,
                topicId: topicId.toString(),
                contentType: ContentType.QUIZ,
                timeSpent: 0, // Will be updated by client
                isCompleted: true,
                score: score, // Store score in main field
                metadata: {
                    attempts: 1,
                    answers: { score, correctAnswersCount, totalQuestions }
                }
            });
        } catch (error) {
            console.error('Failed to create quiz progress record:', error);
        }

        // Award points for quiz completion
        try {
            await pointsService.awardQuizCompletion(userId, quizId, score);
        } catch (error) {
            console.error('Failed to award quiz completion points:', error);
        }
    }

    async handleGenerateQuiz(dto: QuizGenerateDto, userId: number) {
        const { topicId, type, initialConfig } = dto;
        switch (type) {
            case 'initial': {
                let questions = await quizRepo.getInitialQuiz(topicId);

                const shouldShuffle = initialConfig?.shuffle ?? true;
                if (shouldShuffle) {
                    questions = fisherYatesShuffle(questions);
                }

                if (initialConfig?.limit) {
                    questions = questions.slice(0, initialConfig.limit);
                }

                return questions;
            }
            case 'review':
                return quizRepo.getReviewQuiz(topicId, userId);
            case 'due':
                return quizRepo.getDueQuiz(topicId, userId);
            case 'weak':
                return quizRepo.getWeakQuiz(topicId, userId);
            case 'new':
                return quizRepo.getNewQuiz(topicId, userId);
            case 'learning': {
                return quizRepo.getLearningQuiz(topicId, userId);
            }
            case 'wrong':
                return quizRepo.getWrongQuiz(topicId, userId);
            default:
                throw new Error('Invalid quiz type');
        }
    }

    async handleCreateQuiz(data: QuizCreateDto) {
        return await quizRepo.createQuizWithQuestions(data);
    }

    async getQuizById(quizId: number) {
        const result = await quizRepo.getQuizById(quizId);
        if (!result) throw new BadRequest('Quiz not found');
        return result;
    }

    async handleSubmitQuiz(userId: number, quizId: number, results: IQuizResultPayload[]) {
        const correctAnswersCount = results.filter(r => r.correct).length;

        // Record quiz results and each question
        const quizResultId = await quizRepo.saveQuizAndQuestionResults(userId, quizId, results, correctAnswersCount);

        // Get topicId for this quiz
        const topicId = await quizRepo.getTopicIdByQuizId(quizId);
        if (topicId !== -1) {
            await this.recordQuizCompletion(userId, topicId, quizId, correctAnswersCount, results.length);
        }

        // SM-2 for each question
        for (const result of results) {
            const questionTopicId = await quizRepo.getTopicIdByQuestionId(result.questionId);
            if (questionTopicId === -1) continue;

            await applySM2ForQuestion(db, userId, result.questionId, questionTopicId, result.correct, result.confidence);
        }
        return quizResultId;
    }

    async handleGetQuizHistory(topicId: number, userId: number) {
        return await quizRepo.getQuizHistoryByTopic(topicId, userId);
    }

    async getQuizResultDetail(quizResultId: number) {
        const result = await quizRepo.getQuizResultDetail(quizResultId);
        if (!result) throw new BadRequest('Quiz result not found');
        return result;
    }

    async getQuizStatistics(topicId: number) {
        return await quizRepo.getQuizStatistics(topicId);
    }

    async getQuizRecommendation(topicId: number, userId: number) {
    const counts = await quizRepo.getQuizTypeCounts(topicId, userId);

    let recommendedType: 'wrong' | 'review' | 'weak' | 'learning' | 'new' | null = null;
    let reason = '';

    if (counts.wrong > 0) {
        recommendedType = 'wrong';
        reason = 'You recently answered some questions incorrectly';
    } else if (counts.review > 0) {
        recommendedType = 'review';
        reason = 'Some questions are scheduled for review';
    } else if (counts.weak > 0) {
        recommendedType = 'weak';
        reason = 'You have weak questions that need more practice';
    } else if (counts.learning > 0) {
        recommendedType = 'learning';
        reason = 'Continue your learning progress';
    } else if (counts.new > 0) {
        recommendedType = 'new';
        reason = 'New questions are ready to learn';
    }

    return {
        recommendedType,
        reason,
        counts,
    };
}

}

export const quizService = new QuizService();
