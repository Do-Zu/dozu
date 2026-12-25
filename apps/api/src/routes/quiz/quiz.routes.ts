import { Router } from 'express';
import { quizController } from '@/controllers/quiz/quiz.controller';
import { globalAsyncHandler } from '@/middleware/handler/handler.v2';
import {
    validateQuizGenerateQuery,
    validateQuizNextQuery,
    validateQuizCountsQuery,
    validateQuizAnswer,
} from '@/middleware/validations/quiz.validation';
import { validateTopicId } from '@/middleware/validations/flashcard.validation';
import { registerRoute } from '@/routes/register.routes';
import { authMiddleware } from '@/middleware/auth.middleware';

const router = Router();
globalAsyncHandler(router);

router.use(authMiddleware);

router.get('/next', validateQuizNextQuery(), quizController.handleGetNextQuiz);
router.get('/counts', validateQuizCountsQuery(), quizController.handleGetQuizCounts);
router.post('/answers', validateQuizAnswer(), quizController.handleSaveAnswer);
router.get('/generate', validateQuizGenerateQuery(), quizController.handleGenerateQuiz);
router.get('/history', validateTopicId(), quizController.handleGetQuizHistory);
router.get('/history/:quizResultId', quizController.handleGetQuizResultDetail);

registerRoute('/quiz', router, {
    description: 'Generate quiz by topic and type',
    version: 'v1',
    isEnabled: true,
});

export const quizRoutes = router;
