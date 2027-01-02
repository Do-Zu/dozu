/**
 * The reading voice worker thread: checks and loads the model once, then makes what it is sent, one request at a time,
 * so inference never blocks the Local Service. Started and ended by Speaker; protocol in protocol.ts.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { verifyVoiceModel } from '../voice/model';
import { loadReadingEngine, SpeechCancelled } from './engine';
import type { FromWorker, ToWorker, WorkerData } from './protocol';

const port = parentPort;
if (!port) throw new Error('speaker.worker must run as a worker thread');

const post = (message: FromWorker, transfer: ArrayBuffer[] = []) => port.postMessage(message, transfer);
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const { modelDir, model } = workerData as WorkerData;

verifyVoiceModel(modelDir, model)
    .then(() => loadReadingEngine(modelDir, model))
    .then(
        engine => {
            let queue = Promise.resolve();
            const cancelled = new Set<number>();
            port.on('message', (message: ToWorker) => {
                // a cancel is read between two denoising steps of the request that is running
                if (message.type === 'cancel') {
                    cancelled.add(message.id);
                    return;
                }
                queue = queue.then(async () => {
                    if (message.type === 'close') {
                        await engine.release();
                        post({ type: 'closed' });
                        return;
                    }
                    const started = performance.now();
                    try {
                        const { samples, sampleRate } = await engine.speak(message.request, () => cancelled.has(message.id));
                        post({ type: 'result', id: message.id, samples, sampleRate, seconds: (performance.now() - started) / 1000 }, [samples.buffer as ArrayBuffer]);
                    } catch (error) {
                        post({ type: 'error', id: message.id, message: error instanceof SpeechCancelled ? 'Cancelled' : messageOf(error), cancelled: error instanceof SpeechCancelled });
                    } finally {
                        cancelled.delete(message.id);
                    }
                });
            });
            post({ type: 'ready' });
        },
        error => post({ type: 'load-error', message: messageOf(error) })
    );
