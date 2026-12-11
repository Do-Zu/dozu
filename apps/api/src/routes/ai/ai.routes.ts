import { Router } from 'express';
import {
    addConnection,
    deleteConnection,
    listConnections,
    patchConnection,
    putSelection,
    testConnectionDraft,
    testStoredConnection,
} from '@/controllers/ai/connections.controller';
import { listModels } from '@/controllers/ai/models.controller';
import { globalAsyncHandler } from '@/middleware/handler/handler.v2';
import {
    validateAddConnection,
    validatePatchConnection,
    validateSelection,
    validateTestConnection,
} from '@/middleware/validations/ai/connection.validation';
import { registerRoute } from '../register.routes';
import { authMiddleware } from '@/middleware/auth.middleware';

const router = Router();

globalAsyncHandler(router);

router.use(authMiddleware);

router.get('/models', listModels);

router.get('/connections', listConnections);
router.post('/connections/test', validateTestConnection(), testConnectionDraft);
router.post('/connections', validateAddConnection(), addConnection);
router.post('/connections/:id/test', testStoredConnection);
router.patch('/connections/:id', validatePatchConnection(), patchConnection);
router.delete('/connections/:id', deleteConnection);
router.put('/selection', validateSelection(), putSelection);

registerRoute('/ai/', router, {
    version: 'v1',
    isEnabled: true,
});

export const aiRoutes = router;
