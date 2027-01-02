/**
 * The service's one reading voice. Model files are in `<data folder>/voice-models/<model>`, in a folder of their own;
 * DOZU_READING_VOICE_DIR names another folder, and DOZU_READING_VOICE_SOURCE another address to download from
 * (`<source>/<file path>`; development: the files are still checked against their hashes). DOZU_READING_VOICE_IDLE_MS
 * changes how long the model is kept after its last use (development).
 */
import { resolveDataPath } from '@/config/runtimePaths.config';
import logger from '@/utils/logger';
import { modelFolder } from '@/voice/model';
import { READING_VOICE_MODEL } from './model';
import { ReadingVoiceService } from './service';

const source = process.env.DOZU_READING_VOICE_SOURCE;
const idleMs = Number(process.env.DOZU_READING_VOICE_IDLE_MS);

export const readingVoiceService = new ReadingVoiceService({
    dir: resolveDataPath(process.env.DOZU_READING_VOICE_DIR, `voice-models/${modelFolder(READING_VOICE_MODEL)}`),
    model: READING_VOICE_MODEL,
    log: line => logger.info(line),
    ...(idleMs > 0 ? { idleMs } : {}),
    ...(source ? { download: { url: file => `${source.replace(/\/$/, '')}/${file.path}` } } : {}),
});
