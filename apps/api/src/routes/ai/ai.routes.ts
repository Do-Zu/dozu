import { Router } from 'express';
import { modelsController } from '@/controllers/ai/models.controller';
import { globalAsyncHandler } from '@/middleware/handler/handler.v2';
import { registerRoute } from '../register.routes';
import { authMiddleware } from '@/middleware/auth.middleware';

const router = Router();

globalAsyncHandler(router);

router.use(authMiddleware);

router.get('/models', modelsController.listModels);

registerRoute('/ai/', router, {
    version: 'v1',
    isEnabled: true,
});

export const aiRoutes = router;
