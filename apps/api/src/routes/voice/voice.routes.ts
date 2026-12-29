import express, { raw } from 'express';
import {
    cancelVoiceDownload,
    deleteVoiceModel,
    getVoiceStatus,
    startVoiceDownload,
    testVoiceSpeed,
    transcribeVoice,
} from '@/controllers/voice/voice.controller';
import { authMiddleware } from '@/middleware/auth.middleware';
import { globalAsyncHandler } from '@/middleware/handler/handler.v2';
import { registerRoute } from '../register.routes';

/** Voice input (issue #185, docs/voice-input.md). */
const router = express.Router();

globalAsyncHandler(router);
router.use(authMiddleware);

router.get('/status', getVoiceStatus);
router.post('/download', startVoiceDownload);
router.delete('/download', cancelVoiceDownload);
router.delete('/model', deleteVoiceModel);
router.post('/speed-test', testVoiceSpeed);
// a minute of 16 kHz PCM is under 2 MB
router.post('/transcriptions', raw({ type: 'application/octet-stream', limit: '2mb' }), transcribeVoice);

registerRoute('/v1/voice', router, { description: 'voice input on this computer', version: 'v1', isEnabled: true });

export default router;
