// A stand-in embedding worker: says it is ready, then dies on the first request.
const { parentPort } = require('node:worker_threads');
parentPort.postMessage({ type: 'ready', onnxRuntime: 'fake' });
parentPort.on('message', () => process.exit(3));
