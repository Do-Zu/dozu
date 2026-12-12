// A stand-in embedding worker: says it is ready, then dies on the first request.
const { parentPort, threadId } = require('node:worker_threads');
parentPort.postMessage({ type: 'ready', onnxRuntime: 'fake', threadId });
parentPort.on('message', () => process.exit(3));
