import express, { Router } from 'express';
import { globalAsyncHandler } from '@/middleware/handler/handler.v2';
import { getRoutes } from './register.routes';
import logger from '@/utils/logger';
import { isDesktopMode } from '@/config/desktop.config';

const router: Router = express.Router();

//import routers here
import './demo/demo.routes';
import './generate/v1/generate.routes';
import './generate/v3/generate.routes';
import './sse/sse.routes';
import './flashcard/flashcard.routes';
import './topic/topic.routes';
import './mindmap/mindmap.routes';
import './schedule/schedule.routes';
import './uploads/upload.routes';
import './progress/progress.routes';
import './tracking/tracking.routes';
import './question/question.routes';
import './quiz/quiz.routes';
import './inputSet/inputSet.routes';
import './profile/profile.routes';
import './notification/notification.route';
import './onboarding/onboarding.routes';
import './gamification/streak.routes';
import './gamification/points.routes';
import './feynman/feynman.routes';
import './backlog/backlog.routes';
import './anki-setting/ankiSetting.routes';
import './package/package.routes';
import './comment/comment.routes';
import './content/content.routes';
import './embedding/embedding.route';
import './image/image.routes';
import './mediaTranscription/mediaTranscription.routes';
import './convert/convert.routes';
import './feedback/feedback.routes';
import './youtube/youtube.routes';

// Website-only routes: accounts and tokens, roles, classes and class work, plans, payments and the admin screens
// (ADR 0001). Their tables are not in the Desktop database, so the Local Service never loads them; the Learner has
// one identity and every feature unlocked. Each module registers its router when it is imported.
if (!isDesktopMode()) {
    require('./auth/auth.routes');
    require('./admin/admin.routes');
    require('./admin/subscription.route');
    require('./admin/revenue.route');
    require('./admin/payment.route');
    require('./admin/llmModel.routes');
    require('./admin/llmProvider.routes');
    require('./admin/llmApiKey.routes');
    require('./admin/llmApiKeyModel.routes');
    require('./admin/feedback.routes');
    require('./class-based-learning/class.routes');
    require('./subscription/subscription.routes');
    require('./payment/payment.routes');
    require('./teacher-request/teacherRequest.routes');
    require('./class-based-learning/classEnrollment.routes');
    require('./class-based-learning/learning-material/learningMaterial.routes');
    require('./class-based-learning/quizClass.routes');
    require('./class-based-learning/assignment/assignmentSubmission.routes');
    require('./class-based-learning/class-quiz/studentClassQuiz.routes');
    require('./class-based-learning/class-quiz/teacherClassQuiz.routes');
}

// Apply global async handler to router
globalAsyncHandler(router);

try {
    const registeredRoutes = getRoutes();

    if (registeredRoutes.length === 0) {
        logger.warn('No routes registered with the API router');
    }

    registeredRoutes.forEach(({ path, router: moduleRouter }) => {
        try {
            router.use(path, moduleRouter);
            logger.debug(`Mounted route: ${path}`);
        } catch (error) {
            logger.error(`Failed to mount route ${path}`, {
                error: error instanceof Error ? error.message : 'Unknown error',
            });
        }
    });
} catch (error) {
    logger.error('Error mounting API routes', {
        error: error instanceof Error ? error.message : 'Unknown error',
    });
}

export default router;
