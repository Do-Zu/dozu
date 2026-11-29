const { execFile, spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { promisify } = require('node:util');
const { setTimeout: delay } = require('node:timers/promises');
const { request } = require('./localHttp.cjs');

const runFile = promisify(execFile);
const HOST = '127.0.0.1';

function verifiedFile(root, relative) {
    const filename = path.join(root, relative);
    if (!fs.statSync(filename).isFile() || path.relative(filename, fs.realpathSync.native(filename)) !== '') {
        throw new Error('A required staged runtime file is missing or redirected.');
    }
    return filename;
}

async function allocatePorts() {
    const reservations = [];
    try {
        for (let index = 0; index < 3; index++) {
            const server = net.createServer();
            reservations.push(server);
            await new Promise((resolve, reject) => {
                server.once('error', reject);
                server.listen({ host: HOST, port: 0, exclusive: true }, resolve);
            });
        }
        return reservations.map(server => server.address().port);
    } finally {
        await Promise.all(reservations.map(server => new Promise(resolve => server.close(resolve))));
    }
}

async function ownsPort(systemRoot, child, port) {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return false;
    const script = `Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 -LocalPort ${port} -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess`;
    const powershell = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const { stdout } = await runFile(powershell, ['-NoProfile', '-NonInteractive', '-Command', script], {
        windowsHide: true, timeout: 5000,
    });
    return stdout.trim() === String(child.pid) && child.exitCode === null && child.signalCode === null;
}

function startManagedRuntime({ root, dataRoot, databaseUrl, onUnexpectedExit }) {
    if (!path.isAbsolute(root) || path.relative(root, fs.realpathSync.native(root)) !== '') {
        throw new Error('The staged runtime root must be a canonical local directory.');
    }
    if (!databaseUrl || new URL(databaseUrl).hostname !== HOST) {
        throw new Error('The development supervisor requires a provisioned loopback database.');
    }
    const systemRoot = process.env.SystemRoot;
    if (!systemRoot || !path.isAbsolute(systemRoot)) throw new Error('Windows system directory is unavailable.');

    const node = verifiedFile(root, 'node/node.exe');
    const api = verifiedFile(root, 'api/dist/index.js');
    const ui = verifiedFile(root, 'web/apps/web/server.js');
    const python = verifiedFile(root, 'embedding/python/python.exe');
    const embedding = verifiedFile(root, 'embedding/service/run.py');
    const model = path.join(root, 'embedding/service/resources/model');
    if (!fs.statSync(model).isDirectory() || path.relative(model, fs.realpathSync.native(model)) !== '') {
        throw new Error('The staged embedding model directory is unavailable.');
    }

    const capability = randomBytes(32).toString('base64url');
    const embeddingToken = randomBytes(32).toString('base64url');
    const temp = path.join(dataRoot, 'tmp');
    fs.mkdirSync(temp, { recursive: true });
    if (path.relative(temp, fs.realpathSync.native(temp)) !== '') throw new Error('Invalid desktop temp directory.');
    const instanceTemp = fs.mkdtempSync(path.join(temp, 'services-'));
    const env = {
        SystemRoot: systemRoot, WINDIR: systemRoot, PATH: path.join(systemRoot, 'System32'),
        TEMP: instanceTemp, TMP: instanceTemp, DOZU_DATA_DIR: dataRoot,
    };
    const children = [];
    let running = false;
    let stopping;

    function startChild(name, executable, entry, settings, args = []) {
        if (stopping) throw new Error('Desktop startup was stopped.');
        const child = spawn(executable, [...args, entry], {
            cwd: path.dirname(entry), env: { ...env, ...settings }, windowsHide: true,
            shell: false, stdio: 'ignore',
        });
        const record = { child, exited: new Promise(resolve => child.once('close', resolve)), failed: false };
        children.push(record);
        child.on('error', () => { record.failed = true; });
        child.once('close', () => {
            if (running && !stopping) onUnexpectedExit(name);
        });
        return record;
    }

    async function waitUntilReady(record, port, route, token) {
        const origin = `http://${HOST}:${port}`;
        const deadline = Date.now() + 30_000;
        while (!stopping && !record.failed && record.child.exitCode === null && Date.now() < deadline) {
            try {
                if (await ownsPort(systemRoot, record.child, port)) {
                    const headers = token ? { Authorization: `Bearer ${token}` } : {};
                    const result = await request(origin, route, 'GET', headers);
                    if (result.status === 200 && record.child.exitCode === null) return;
                }
            } catch {
                // Retry until the bounded startup deadline.
            }
            await delay(250);
        }
        throw new Error('A managed local service failed to become ready.');
    }

    function stop() {
        if (stopping) return stopping;
        // Publish the shutdown promise before any asynchronous cleanup.
        stopping = Promise.resolve().then(async () => {
            for (const record of [...children].reverse()) {
                const { child, exited, graceful } = record;
                if (child.pid && child.exitCode === null && child.signalCode === null) {
                    if (graceful) {
                        await graceful().catch(() => {});
                        await Promise.race([exited, delay(8000)]);
                    }
                    if (child.exitCode === null && child.signalCode === null) child.kill();
                }
                await Promise.race([exited, delay(3000)]);
            }
        });
        return stopping;
    }

    const ready = (async () => {
        const [embeddingPort, apiPort, uiPort] = await allocatePorts();
        const embeddingOrigin = `http://${HOST}:${embeddingPort}`;
        const apiOrigin = `http://${HOST}:${apiPort}`;
        const uiOrigin = `http://${HOST}:${uiPort}`;
        const worker = startChild('embedding', python, embedding, {
            DOZU_EMBEDDING_PROFILE: 'desktop',
            DOZU_EMBEDDING_PORT: String(embeddingPort),
            DOZU_EMBEDDING_TOKEN: embeddingToken,
            DOZU_EMBEDDING_MODEL_PATH: model,
            DOZU_EMBEDDING_FILE_ROOT: path.join(dataRoot, 'files', 'uploads'),
            UPLOAD_DIR: path.join(dataRoot, 'files', 'uploads'),
        }, ['-I', '-B']);
        worker.graceful = async () => {
            if (await ownsPort(systemRoot, worker.child, embeddingPort)) {
                await request(embeddingOrigin, '/shutdown', 'POST', { Authorization: `Bearer ${embeddingToken}` });
            }
        };
        await waitUntilReady(worker, embeddingPort, '/health', embeddingToken);

        const backend = startChild('API', node, api, {
            NODE_ENV: 'production', PORT: String(apiPort), HOST: HOST,
            DOZU_RUNTIME_PROFILE: 'desktop', DOZU_DESKTOP_DATABASE_URL: databaseUrl,
            DOZU_DESKTOP_UI_ORIGIN: uiOrigin, DOZU_DESKTOP_BOOTSTRAP_TOKEN: capability,
            EMBEDDING_API_URL: embeddingOrigin, DOZU_EMBEDDING_TOKEN: embeddingToken,
            UPLOAD_DIR: path.join(dataRoot, 'files', 'uploads'),
        });
        await waitUntilReady(backend, apiPort, '/health');

        const frontend = startChild('UI', node, ui, {
            NODE_ENV: 'production', PORT: String(uiPort), HOSTNAME: HOST,
            DOZU_RUNTIME_PROFILE: 'desktop', DOZU_DESKTOP_UI_ORIGIN: uiOrigin,
            DOZU_DESKTOP_API_ORIGIN: apiOrigin,
        });
        await waitUntilReady(frontend, uiPort, '/api/desktop/runtime-config');
        if (stopping || children.some(record => record.failed || record.child.exitCode !== null
            || record.child.signalCode !== null)) {
            throw new Error('A managed local service exited during startup.');
        }
        running = true;
        return { uiOrigin, apiOrigin, capability };
    })().catch(async (error) => {
        await stop();
        throw error;
    });

    return { ready, stop };
}

module.exports = { startManagedRuntime };
