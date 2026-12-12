/**
 * The embedding worker thread: verifies and loads the model once, then embeds the texts it is sent, one request at a
 * time (the Python service held a lock around inference too). Started by LocalEmbedder; protocol in protocol.ts.
 */
import { parentPort, threadId, workerData } from 'node:worker_threads';
import { loadEngine } from './engine';
import { EmbeddingModelError } from './model';
import type { ToWorker, WorkerData, FromWorker } from './protocol';

const port = parentPort;
if (!port) throw new Error('embedder.worker must run as a worker thread');

const post = (message: FromWorker, transfer: ArrayBuffer[] = []) => port.postMessage(message, transfer);
const codeOf = (error: unknown, fallback: EmbeddingModelError['code']) => (error instanceof EmbeddingModelError ? error.code : fallback);
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const { modelDir, threads } = workerData as WorkerData;

loadEngine({ modelDir, threads }).then(
    engine => {
        let queue = Promise.resolve();
        port.on('message', (message: ToWorker) => {
            queue = queue.then(async () => {
                try {
                    if (message.type === 'chunk') {
                        post({ type: 'chunks', id: message.id, chunks: message.texts.map(text => engine.chunk(text)) });
                        return;
                    }
                    const vectors = await engine.embedBatch(message.texts);
                    post({ type: 'result', id: message.id, vectors }, vectors.map(v => v.buffer as ArrayBuffer));
                } catch (error) {
                    post({ type: 'error', id: message.id, code: 'EMBEDDING_FAILED', message: `Embedding failed: ${messageOf(error)}` });
                }
            });
        });
        post({ type: 'ready', onnxRuntime: engine.onnxRuntime, threadId });
    },
    error => post({ type: 'load-error', code: codeOf(error, 'MODEL_LOAD_FAILED'), message: messageOf(error) })
);
