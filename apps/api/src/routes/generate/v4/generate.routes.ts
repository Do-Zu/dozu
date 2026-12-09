import { Router } from 'express';
import { streamGeneration } from '@/controllers/generate/v4/generate.controller';
import { globalAsyncHandler } from '@/middleware/handler/handler.v2';
import { registerRoute } from '../../register.routes';
import { authMiddleware } from '@/middleware/auth.middleware';

const router = Router();

globalAsyncHandler(router);

router.use(authMiddleware);

router.post('/stream', streamGeneration);

registerRoute('/generate/v4/', router, {
    version: 'v4',
    isEnabled: true,
});

export const generateRoutesV4 = router;
