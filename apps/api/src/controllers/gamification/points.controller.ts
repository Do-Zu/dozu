import { Request, Response } from 'express';
import pointsService from '@/services/gamification/points.service';
import { progressService } from '@/services/progress/progress.service';
import topicRepo from '@/repositories/topic.repo';
import { SuccessResponse } from '@/core/success';
import { BadRequest, DatabaseError } from '@/core/error';
import { getUserIdFromRequest } from '@/utils/auth/authHelpers.utils';
import { ContentType, ProgressStatus } from '@/types/progress/progress.type';

export class PointsController {
  constructor() {}

  // GET /api/gamification/points
  getUserPoints = async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = getUserIdFromRequest(req);
      const points = await pointsService.getUserPoints(userId);
      
      SuccessResponse.ok(res, points, 'User points retrieved successfully');
    } catch (error) {
      if (error instanceof BadRequest) {
        throw error;
      } else if (error instanceof Error) {
        throw new DatabaseError(error.message);
      } else {
        throw new DatabaseError('Failed to get user points');
      }
    }
  };

  // GET /api/gamification/points/summary
  getPointSummary = async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = getUserIdFromRequest(req);
      const summary = await pointsService.getPointSummary(userId);
      
      SuccessResponse.ok(res, summary, 'Point summary retrieved successfully');
    } catch (error) {
      if (error instanceof BadRequest) {
        throw error;
      } else if (error instanceof Error) {
        throw new DatabaseError(error.message);
      } else {
        throw new DatabaseError('Failed to get point summary');
      }
    }
  };

  // GET /api/gamification/points/history
  getPointHistory = async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = getUserIdFromRequest(req);
      const limit = parseInt(req.query.limit as string) || 50;
      const history = await pointsService.getPointHistory(userId, limit);
      
      SuccessResponse.ok(res, history, 'Point history retrieved successfully');
    } catch (error) {
      if (error instanceof BadRequest) {
        throw error;
      } else if (error instanceof Error) {
        throw new DatabaseError(error.message);
      } else {
        throw new DatabaseError('Failed to get point history');
      }
    }
  };

  // POST /api/gamification/points/spend
  spendPoints = async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = getUserIdFromRequest(req);
      const { points, type, description } = req.body;

      const spend = Number(points);
      if (!Number.isFinite(spend) || !Number.isInteger(spend) || spend <= 0) {
        throw new BadRequest('Field "points" must be a positive integer');
      }
      if (typeof type !== 'string' || !type.trim()) {
        throw new BadRequest('Field "type" must be a non-empty string');
      }
      if (typeof description !== 'string' || !description.trim()) {
        throw new BadRequest('Field "description" must be a non-empty string');
      }

      const result = await pointsService.spendPoints(userId, spend, type.trim(), description.trim());
      
      SuccessResponse.ok(res, result, 'Points spent successfully');
    } catch (error) {
      if (error instanceof BadRequest) {
        throw error;
      } else if (error instanceof Error && error.message === 'Insufficient points') {
        throw new BadRequest('Insufficient points');
      } else if (error instanceof Error) {
        throw new DatabaseError(error.message);
      } else {
        throw new DatabaseError('Failed to spend points');
      }
    }
  };

  // POST /api/gamification/points/award/lesson
  awardLessonPoints = async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = getUserIdFromRequest(req);
      const { lessonId } = req.body;

      if (!lessonId) {
        throw new BadRequest('Lesson ID is required');
      }
      const topicId = parseInt(lessonId);
      
      // Validate that the topic/lesson exists
      const topic = await topicRepo.getTopicById(topicId);
      if (!topic) {
        throw new BadRequest('Lesson not found');
      }

      // Check if lesson is already completed in progress
      const progressRecords = await progressService.getAllProgress({
        userId,
        topicId,
        contentType: ContentType.TOPIC
      });
      
      const completedProgress = progressRecords.find(
        p => p.status === ProgressStatus.COMPLETED
      );

      if (!completedProgress) {
        throw new BadRequest('Lesson must be completed before points can be awarded');
      }

      // Check if points were already awarded for this lesson
      const pointHistory = await pointsService.getPointHistory(userId, 100);
      const alreadyAwarded = pointHistory.some(
        transaction => 
          transaction.type === 'lesson_completed' && 
          transaction.relatedId === topicId &&
          transaction.relatedType === 'lesson'
      );

      if (alreadyAwarded) {
        throw new BadRequest('Points for this lesson have already been awarded');
      }

      await pointsService.awardLessonCompletion(userId, topicId);
      
      SuccessResponse.ok(res, null, 'Lesson completion points awarded');
    } catch (error) {
      if (error instanceof BadRequest) {
        throw error;
      } else if (error instanceof Error) {
        throw new DatabaseError(error.message);
      } else {
        throw new DatabaseError('Failed to award lesson points');
      }
    }
  };

  // POST /api/gamification/points/award/quiz
  awardQuizPoints = async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = getUserIdFromRequest(req);
      const { quizId, score } = req.body;

      if (!quizId || score === undefined) {
        throw new BadRequest('Quiz ID and score are required');
      }
      await pointsService.awardQuizCompletion(userId, parseInt(quizId), score);
      
      SuccessResponse.ok(res, null, 'Quiz completion points awarded');
    } catch (error) {
      if (error instanceof BadRequest) {
        throw error;
      } else if (error instanceof Error) {
        throw new DatabaseError(error.message);
      } else {
        throw new DatabaseError('Failed to award quiz points');
      }
    }
  };

  // POST /api/gamification/points/award/topic
  awardTopicPoints = async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = getUserIdFromRequest(req);
      const { topicId } = req.body;

      if (!topicId) {
        throw new BadRequest('Topic ID is required');
      }
      await pointsService.awardTopicCompletion(userId, parseInt(topicId));
      
      SuccessResponse.ok(res, null, 'Topic completion points awarded');
    } catch (error) {
      if (error instanceof BadRequest) {
        throw error;
      } else if (error instanceof Error) {
        throw new DatabaseError(error.message);
      } else {
        throw new DatabaseError('Failed to award topic points');
      }
    }
  };

  // POST /api/gamification/points/award/flashcard
  awardFlashcardPoints = async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = getUserIdFromRequest(req);
      const { flashcardId } = req.body;

      if (!flashcardId) {
        throw new BadRequest('Flashcard ID is required');
      }
      await pointsService.awardFlashcardReview(userId, parseInt(flashcardId));
      
      SuccessResponse.ok(res, null, 'Flashcard review points awarded');
    } catch (error) {
      if (error instanceof BadRequest) {
        throw error;
      } else if (error instanceof Error) {
        throw new DatabaseError(error.message);
      } else {
        throw new DatabaseError('Failed to award flashcard points');
      }
    }
  };

  // POST /api/gamification/points/award/daily-goal
  awardDailyGoalPoints = async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = getUserIdFromRequest(req);
      await pointsService.awardDailyGoal(userId);
      
      SuccessResponse.ok(res, null, 'Daily goal points awarded');
    } catch (error) {
      if (error instanceof BadRequest) {
        throw error;
      } else if (error instanceof Error) {
        throw new DatabaseError(error.message);
      } else {
        throw new DatabaseError('Failed to award daily goal points');
      }
    }
  };
}

export default new PointsController();
