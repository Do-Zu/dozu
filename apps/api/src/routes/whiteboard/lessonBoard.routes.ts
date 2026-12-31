import { Router } from 'express';
import {
    checkLessonBoardAnswer,
    deleteLessonBoard,
    getLessonBoard,
    makeLessonBoard,
    objectToLessonBoard,
    revealLessonBoardAnswer,
    saveLessonBoard,
    streamLessonBoardExplanation,
    streamLessonBoardQuestion,
} from '@/controllers/whiteboard/lessonBoard.controller';
import { globalAsyncHandler } from '@/middleware/handler/handler.v2';
import { authMiddleware } from '@/middleware/auth.middleware';

/** Mounted on /topics/:topicId/board, after the topic has been found and checked, as the lesson chat is. */
const router = Router({ mergeParams: true });

globalAsyncHandler(router);
router.use(authMiddleware);

router.get('/', getLessonBoard);
router.post('/', makeLessonBoard);
router.patch('/', saveLessonBoard);
router.post('/answers', checkLessonBoardAnswer);
router.post('/reveal', revealLessonBoardAnswer);
router.post('/questions/stream', streamLessonBoardQuestion);
router.post('/explanations/stream', streamLessonBoardExplanation);
router.post('/objections', objectToLessonBoard);
router.delete('/', deleteLessonBoard);

export const lessonBoardRoutes = router;
