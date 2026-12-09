import express from 'express';
import { registerRoute } from '../register.routes';
import { globalAsyncHandler } from '@/middleware/handler/handler.v2';
import { authMiddleware } from '@/middleware/auth.middleware';
import { getLearner, updateLearner } from '@/controllers/learner/learner.controller';

const router = express.Router();
globalAsyncHandler(router);

// The one Learner of this installation (ADR 0001). Replaces the account endpoints (/auth/profile, /profile/password).
router.use(authMiddleware);
router.get('/', getLearner);
router.patch('/', updateLearner);

registerRoute('/learner', router, {
    description: 'The single local Learner',
    version: 'v1',
    isEnabled: true,
});

export default router;
