import express from 'express';
import {
    cancelReadingVoiceDownload,
    deleteReadingVoiceModel,
    getReadingVoiceStatus,
    loadReadingVoice,
    speakReadingVoice,
    startReadingVoiceDownload,
    testReadingVoiceSpeed,
} from '@/controllers/reading-voice/readingVoice.controller';
import { authMiddleware } from '@/middleware/auth.middleware';
import { globalAsyncHandler } from '@/middleware/handler/handler.v2';
import { registerRoute } from '../register.routes';

/** The voice that reads explanations aloud (docs/whiteboard-reading-voice.md). */
const router = express.Router();

globalAsyncHandler(router);
router.use(authMiddleware);

router.get('/status', getReadingVoiceStatus);
router.post('/download', startReadingVoiceDownload);
router.delete('/download', cancelReadingVoiceDownload);
router.delete('/model', deleteReadingVoiceModel);
router.post('/speed-test', testReadingVoiceSpeed);
router.post('/load', loadReadingVoice);
// the JSON body is read by the service-wide parser
router.post('/speech', speakReadingVoice);

registerRoute('/v1/reading-voice', router, { description: 'the voice that reads explanations aloud', version: 'v1', isEnabled: true });

export default router;
