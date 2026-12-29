/**
 * The service's one voice input. Model files are in `<data folder>/voice-models/<model>`; DOZU_VOICE_MODEL_DIR names
 * another folder, and DOZU_VOICE_MODEL_SOURCE another address to download from (development: the files are still
 * checked against their hashes).
 */
import { resolveDataPath } from '@/config/runtimePaths.config';
import logger from '@/utils/logger';
import { modelFolder, VOICE_MODEL } from './model';
import { VoiceService } from './service';

const source = process.env.DOZU_VOICE_MODEL_SOURCE;

export const voiceService = new VoiceService({
    dir: resolveDataPath(process.env.DOZU_VOICE_MODEL_DIR, `voice-models/${modelFolder(VOICE_MODEL)}`),
    model: VOICE_MODEL,
    log: line => logger.info(line),
    ...(source ? { download: { url: file => `${source.replace(/\/$/, '')}/${file.path}` } } : {}),
});
