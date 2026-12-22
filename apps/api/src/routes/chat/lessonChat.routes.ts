import { Router } from 'express';
import { clearLessonChat, getLessonChat, streamLessonChat } from '@/controllers/chat/lessonChat.controller';
import { globalAsyncHandler } from '@/middleware/handler/handler.v2';
import { authMiddleware } from '@/middleware/auth.middleware';

/** Mounted on /topics/:topicId/chat, after the topic has been found and checked. */
const router = Router({ mergeParams: true });

globalAsyncHandler(router);
router.use(authMiddleware);

router.get('/', getLessonChat);
router.delete('/', clearLessonChat);
router.post('/stream', streamLessonChat);

export const lessonChatRoutes = router;
