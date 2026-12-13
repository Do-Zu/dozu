import { progressService, IProgressCreate, IProgressUpdate } from './progress.service';
import { gamificationService } from '../gamification/gamification.service';
import { ContentType, ProgressStatus } from '@/types/progress';

export interface StreakProgressData {
    userId: string;
    contentId: string;
    topicId?: string;
    contentType: ContentType;
    status: ProgressStatus;
    completionPercentage?: number;
    score?: number;
    timeSpent?: number;
    metadata?: {
        attempts?: number;
        lastPosition?: number;
        answers?: Record<string, any>;
        notes?: string;
    };
}

class StreakProgressService {
    /**
     * Track learning activity and update both progress and streak
     */
    async trackLearningActivity(data: StreakProgressData): Promise<{
        progressUpdated: boolean;
        streakUpdated: boolean;
        message: string;
    }> {
        try {
            // 1. Update or create progress record
            const progressResult = await this.updateProgressRecord(data);

            // 2. Check if this activity qualifies for streak update
            const shouldUpdateStreak = this.shouldUpdateStreak(data);

            let streakResult = false;
            if (shouldUpdateStreak) {
                // 3. Update the Learner's streak if the activity qualifies
                streakResult = await this.updateStreak();
            }

            return {
                progressUpdated: progressResult,
                streakUpdated: streakResult,
                message: streakResult ? 'Progress and streak updated successfully!' : 'Progress updated successfully!',
            };
        } catch (error) {
            throw new Error('Failed to track learning activity');
        }
    }

    /**
     * Update or create progress record
     */
    private async updateProgressRecord(data: StreakProgressData): Promise<boolean> {
        try {
            // Check if progress record exists
            const existingProgress = await progressService.getAllProgress({
                userId: data.userId,
                topicId: data.topicId || data.contentId,
                contentType: data.contentType,
            });

            if (existingProgress.length > 0) {
                // Update existing progress
                const progressId = existingProgress[0].id;
                const updateData: IProgressUpdate = {
                    status: data.status,
                    completionPercentage: data.completionPercentage,
                    score: data.score,
                    lastInteractionAt: new Date(),
                    metadata: {
                        ...data.metadata,
                        timeSpent: data.timeSpent,
                    },
                };

                await progressService.updateProgress(progressId, updateData);
            } else {
                // Create new progress record
                const createData = {
                    userId: data.userId,
                    topicId: data.topicId || data.contentId, // Server expects topicId, not contentId
                    contentType: data.contentType,
                    status: data.status,
                    completionPercentage: data.completionPercentage || 0,
                    score: data.score,
                    metadata: {
                        ...data.metadata,
                        timeSpent: data.timeSpent,
                    },
                } as IProgressCreate;

                await progressService.createProgress(createData);
            }

            return true;
        } catch (error) {
            return false;
        }
    }

    /**
     * Check if this activity qualifies for streak update
     */
    private shouldUpdateStreak(data: StreakProgressData): boolean {
        // Only update streak for meaningful learning activities
        const qualifyingStatuses = [ProgressStatus.IN_PROGRESS, ProgressStatus.COMPLETED];
        const qualifyingContentTypes = [ContentType.FLASHCARD, ContentType.QUIZ];

        return (
            qualifyingStatuses.includes(data.status) &&
            qualifyingContentTypes.includes(data.contentType) &&
            (data.completionPercentage || 0) > 0 // Must have some progress
        );
    }

    /**
     * Update the Learner's streak
     */
    private async updateStreak(): Promise<boolean> {
        try {
            await gamificationService.updateStreak();
            return true;
        } catch (error) {
            console.error('Error updating streak:', error);
            return false;
        }
    }

    /**
     * Track flashcard learning session
     */
    async trackFlashcardSession(
        userId: string,
        topicId: string,
        flashcardsStudied: number,
        accuracy: number,
        timeSpent: number,
    ): Promise<{ progressUpdated: boolean; streakUpdated: boolean; message: string }> {
        const status = flashcardsStudied > 0 ? ProgressStatus.IN_PROGRESS : ProgressStatus.NOT_STARTED;

        const result = await this.trackLearningActivity({
            userId,
            contentId: topicId,
            contentType: ContentType.FLASHCARD,
            status,
            completionPercentage: Math.min(100, flashcardsStudied * 10), // Rough estimate
            score: accuracy,
            timeSpent,
            metadata: {
                attempts: 1,
                answers: { flashcardsStudied, accuracy },
            },
        });

        return result;
    }

    /**
     * Track quiz completion
     */
    async trackQuizCompletion(
        userId: string,
        quizId: string,
        score: number,
        timeSpent: number,
        topicId?: string,
    ): Promise<{ progressUpdated: boolean; streakUpdated: boolean; message: string }> {
        return this.trackLearningActivity({
            userId,
            contentId: quizId,
            topicId: topicId || quizId, // Use topicId if provided, otherwise fallback to quizId
            contentType: ContentType.QUIZ,
            status: ProgressStatus.COMPLETED,
            completionPercentage: 100,
            score,
            timeSpent,
            metadata: {
                attempts: 1,
                answers: { score, timeSpent },
            },
        });
    }
}

export const streakProgressService = new StreakProgressService();
