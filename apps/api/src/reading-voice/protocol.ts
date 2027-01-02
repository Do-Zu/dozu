/** Messages between Speaker (Local Service main thread) and speaker.worker. */
import type { SpeechRequest } from './engine';
import type { ReadingVoiceModel } from './model';

export interface WorkerData {
    modelDir: string;
    model: ReadingVoiceModel;
}

export type ToWorker =
    | { type: 'speak'; id: number; request: SpeechRequest }
    | { type: 'cancel'; id: number }
    | { type: 'close' };

export type FromWorker =
    | { type: 'ready' }
    | { type: 'load-error'; message: string }
    // `seconds` is the time spent making the sound in the worker, without the load
    | { type: 'result'; id: number; samples: Float32Array; sampleRate: number; seconds: number }
    | { type: 'error'; id: number; message: string; cancelled: boolean }
    | { type: 'closed' };
