import { Request, Response } from 'express';
import { getUserIdFromRequest } from '@/utils/auth/authHelpers.utils';
import { SuccessResponse } from '@/core/success';
import { quizService } from '@/services/quiz/quiz.service';
import topicService from '@/services/topic/topic.service';
import { QuizGenerateDto, QuizNextDto, QuizCountsDto, QuizAnswerDto } from '@/dtos/quiz/quiz.dto';
import { BadRequest } from '@/core/error';
import { getLearnerTimezone } from '@/utils/date';

class QuizController {
    constructor() {}

    async handleGenerateQuiz(req: Request, res: Response): Promise<void> {
        const dto = req.query as unknown as QuizGenerateDto;
        const { topicId } = dto;

        const isExisted = await topicService.doesTopicExist(Number(topicId));
        if (!isExisted) throw new BadRequest('Topic does not exist');

        const questions = await quizService.handleGenerateQuiz(dto);
        SuccessResponse.ok(res, questions);
    }

    async handleGetNextQuiz(req: Request, res: Response): Promise<void> {
        const userId = getUserIdFromRequest(req);
        const dto = req.validated?.query as QuizNextDto;

        const isExisted = await topicService.doesTopicExist(dto.topicId);
        if (!isExisted) throw new BadRequest('Topic does not exist');

        SuccessResponse.ok(res, await quizService.getNextQuiz(dto, userId));
    }

    async handleGetQuizCounts(req: Request, res: Response): Promise<void> {
        const userId = getUserIdFromRequest(req);
        const { topicId } = req.validated?.query as QuizCountsDto;

        const isExisted = await topicService.doesTopicExist(topicId);
        if (!isExisted) throw new BadRequest('Topic does not exist');

        SuccessResponse.ok(res, await quizService.getLessonCounts(topicId, userId));
    }

    async handleSaveAnswer(req: Request, res: Response): Promise<void> {
        const userId = getUserIdFromRequest(req);
        const dto = req.validated?.body as QuizAnswerDto;

        const isExisted = await topicService.doesTopicExist(dto.topicId);
        if (!isExisted) throw new BadRequest('Topic does not exist');

        SuccessResponse.ok(res, await quizService.saveAnswer(userId, dto, getLearnerTimezone(req)));
    }

    async handleGetQuizHistory(req: Request, res: Response): Promise<void> {
        const userId = getUserIdFromRequest(req);
        const topicId = Number(req.query.topicId);

        const isExisted = await topicService.doesTopicExist(topicId);
        if (!isExisted) throw new BadRequest('Topic does not exist');

        const history = await quizService.handleGetQuizHistory(topicId, userId);
        SuccessResponse.ok(res, history);
    }

    async handleGetQuizResultDetail(req: Request, res: Response): Promise<void> {
        const { quizResultId } = req.params;

        const parsedId = parseInt(quizResultId);
        if (isNaN(parsedId)) throw new BadRequest('Invalid quizResultId');

        const data = await quizService.getQuizResultDetail(parsedId);
        SuccessResponse.ok(res, data);
    }
}

export const quizController = new QuizController();
