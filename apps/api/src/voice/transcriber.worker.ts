/**
 * The voice worker thread: checks and loads the speech-to-text model once, then works through what it is sent, one at a
 * time, so inference never blocks the Local Service. Started and ended by Transcriber; protocol in protocol.ts.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { loadVoiceEngine } from './engine';
import { verifyVoiceModel } from './model';
import type { FromWorker, ToWorker, WorkerData } from './protocol';

const port = parentPort;
if (!port) throw new Error('transcriber.worker must run as a worker thread');

const post = (message: FromWorker) => port.postMessage(message);
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const { modelDir, model } = workerData as WorkerData;

verifyVoiceModel(modelDir, model)
    .then(() => loadVoiceEngine(modelDir, model))
    .then(
        engine => {
            let queue = Promise.resolve();
            const cancelled = new Set<number>();
            port.on('message', (message: ToWorker) => {
                // a cancel is read between two decoder steps of the request that is running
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
                        const out =
                            message.type === 'benchmark'
                                ? (await engine.benchmark(message.samples, message.steps), {})
                                : await engine.transcribe(message.samples, () => cancelled.has(message.id));
                        post({ type: 'result', id: message.id, ...out, seconds: (performance.now() - started) / 1000 });
                    } catch (error) {
                        post({ type: 'error', id: message.id, message: messageOf(error) });
                    } finally {
                        cancelled.delete(message.id);
                    }
                });
            });
            post({ type: 'ready' });
        },
        error => post({ type: 'load-error', message: messageOf(error) })
    );
