/** Messages between Transcriber (Local Service main thread) and transcriber.worker. */
import type { Language } from './engine';
import type { VoiceModel } from './model';

export interface WorkerData {
    modelDir: string;
    model: VoiceModel;
}

export type ToWorker =
    | { type: 'transcribe'; id: number; samples: Float32Array }
    | { type: 'benchmark'; id: number; samples: Float32Array; steps: number }
    | { type: 'cancel'; id: number }
    | { type: 'close' };

export type FromWorker =
    | { type: 'ready' }
    | { type: 'load-error'; message: string }
    | { type: 'result'; id: number; text?: string; language?: Language; seconds: number }
    | { type: 'error'; id: number; message: string }
    | { type: 'closed' };
