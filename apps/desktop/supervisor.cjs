const { execFile, spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { promisify } = require('node:util');
const { setTimeout: delay } = require('node:timers/promises');
const { request } = require('./localHttp.cjs');
const { preparePostgres, prepareProviderStorageKey } = require('./postgresBootstrap.cjs');
const { ensurePrivateDirectory } = require('./windowsStorage.cjs');

const runFile = promisify(execFile);
const HOST = '127.0.0.1';

function verifiedFile(root, relative) {
    const filename = path.join(root, relative);
    if (!fs.statSync(filename).isFile() || path.relative(filename, fs.realpathSync.native(filename)) !== '') {
        throw new Error('A required staged runtime file is missing or redirected.');
    }
    return filename;
}

async function allocatePorts(count) {
    const reservations = [];
    try {
        for (let index = 0; index < count; index++) {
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

function isListening(port) {
    return new Promise(resolve => {
        const socket = net.createConnection({ host: HOST, port });
        socket.setTimeout(250, () => socket.destroy());
        socket.on('error', () => {});
        socket.once('close', () => resolve(false));
        socket.once('connect', () => {
            socket.destroy();
            resolve(true);
        });
    });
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

function startManagedRuntime({ root, dataRoot, databaseUrl, managePostgres, safeStorage, onUnexpectedExit }) {
    if (!path.isAbsolute(root) || path.relative(root, fs.realpathSync.native(root)) !== '') {
        throw new Error('The staged runtime root must be a canonical local directory.');
    }
    let database = databaseUrl ? new URL(databaseUrl) : undefined;
    if ((!database && !managePostgres) || (database && (database.hostname !== HOST
        || !['postgresql:', 'postgres:'].includes(database.protocol)
        || (!managePostgres && !database.port)
        || !database.username || !database.password || !/^\/[A-Za-z0-9_-]+$/.test(database.pathname)
        || /[\s?#]/.test(databaseUrl)))) {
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
    const postgres = managePostgres ? verifiedFile(root, 'postgresql/bin/postgres.exe') : undefined;
    const pgCtl = managePostgres ? verifiedFile(root, 'postgresql/bin/pg_ctl.exe') : undefined;
    const pgIsReady = managePostgres ? verifiedFile(root, 'postgresql/bin/pg_isready.exe') : undefined;
    const initdb = managePostgres && !database ? verifiedFile(root, 'postgresql/bin/initdb.exe') : undefined;
    const cluster = path.join(dataRoot, 'database', 'cluster');
    const pidFile = path.join(cluster, 'postmaster.pid');

    const capability = randomBytes(32).toString('base64url');
    const embeddingToken = randomBytes(32).toString('base64url');
    const temp = ensurePrivateDirectory(path.join(dataRoot, 'tmp'));
    const instanceTemp = fs.mkdtempSync(path.join(temp, 'services-'));
    const env = {
        SystemRoot: systemRoot, WINDIR: systemRoot, PATH: path.join(systemRoot, 'System32'),
        TEMP: instanceTemp, TMP: instanceTemp, DOZU_DATA_DIR: dataRoot,
    };
    const children = [];
    let running = false;
    let stopping;
    let databasePreparation;

    function startChild(name, executable, args, cwd, settings = {}, stdio = 'ignore') {
        if (stopping) throw new Error('Desktop startup was stopped.');
        const child = spawn(executable, args, {
            cwd, env: { ...env, ...settings }, windowsHide: true,
            shell: false, stdio,
        });
        const record = { name, child, exited: new Promise(resolve => child.once('close', resolve)), failed: false };
        children.push(record);
        child.on('error', () => { record.failed = true; });
        child.once('close', () => {
            if (running && !stopping) onUnexpectedExit(name);
        });
        return record;
    }

    async function waitUntilReady(record, port, probe) {
        const deadline = Date.now() + 30_000;
        while (!stopping && !record.failed && record.child.exitCode === null && Date.now() < deadline) {
            try {
                // Start PowerShell only after the port accepts TCP. Send credentials only after checking ownership.
                if (await isListening(port) && await ownsPort(systemRoot, record.child, port)) {
                    if (await probe() && record.child.exitCode === null && record.child.signalCode === null) return;
                }
            } catch {
                // Retry until the bounded startup deadline.
            }
            await delay(250);
        }
        throw new Error(`The managed ${record.name} service failed to become ready.`);
    }

    function stop() {
        if (stopping) return stopping;
        // Publish the shutdown promise before any asynchronous cleanup.
        stopping = Promise.resolve().then(async () => {
            await databasePreparation?.catch(() => {});
            let databaseStopFailed = false;
            for (const record of [...children].reverse()) {
                const { child, exited, graceful } = record;
                if (child.pid && child.exitCode === null && child.signalCode === null) {
                    if (graceful) {
                        await graceful().catch(() => {});
                        await Promise.race([exited, delay(8000)]);
                    }
                    if (child.exitCode === null && child.signalCode === null) {
                        if (record.noForceStop) {
                            databaseStopFailed = true;
                            continue;
                        }
                        child.kill();
                    }
                }
                await Promise.race([exited, delay(3000)]);
            }
            if (databaseStopFailed) throw new Error('PostgreSQL did not stop cleanly');
        });
        return stopping;
    }

    const startup = (async () => {
        const [embeddingPort, apiPort, uiPort, databasePort] = await allocatePorts(managePostgres ? 4 : 3);
        if (stopping) throw new Error('Desktop startup was stopped.');
        const embeddingOrigin = `http://${HOST}:${embeddingPort}`;
        const apiOrigin = `http://${HOST}:${apiPort}`;
        const uiOrigin = `http://${HOST}:${uiPort}`;
        const worker = startChild('embedding', python, ['-I', '-B', embedding], path.dirname(embedding), {
            DOZU_EMBEDDING_PROFILE: 'desktop',
            DOZU_EMBEDDING_PORT: String(embeddingPort),
            DOZU_EMBEDDING_TOKEN: embeddingToken,
            DOZU_EMBEDDING_MODEL_PATH: model,
            DOZU_EMBEDDING_FILE_ROOT: path.join(dataRoot, 'files', 'uploads'),
            UPLOAD_DIR: path.join(dataRoot, 'files', 'uploads'),
        });
        worker.graceful = async () => {
            if (await ownsPort(systemRoot, worker.child, embeddingPort)) {
                await request(embeddingOrigin, '/shutdown', 'POST', { Authorization: `Bearer ${embeddingToken}` });
            }
        };
        let checkDatabase;
        if (managePostgres) {
            const externallyProvisioned = !!database;
            if (!database) {
                databasePreparation = preparePostgres({ dataRoot, initdb, env, safeStorage });
                database = await databasePreparation;
            }
            const versionFile = verifiedFile(cluster, 'PG_VERSION');
            if (externallyProvisioned) ensurePrivateDirectory(cluster);
            for (const file of ['postgresql.conf', 'pg_hba.conf', 'pg_ident.conf']) verifiedFile(cluster, file);
            if (fs.readFileSync(versionFile, 'utf8').trim() !== '17'
                || fs.lstatSync(pidFile, { throwIfNoEntry: false })) {
                throw new Error('The PostgreSQL cluster has an unsupported version or requires recovery.');
            }
            database.port = String(databasePort);
            const db = startChild('database', postgres, [
                '-D', cluster, '-h', HOST, '-p', String(databasePort),
                '-c', `data_directory=${cluster}`,
                '-c', `config_file=${path.join(cluster, 'postgresql.conf')}`,
                '-c', `hba_file=${path.join(cluster, 'pg_hba.conf')}`,
                '-c', `ident_file=${path.join(cluster, 'pg_ident.conf')}`,
                '-c', 'primary_conninfo=', '-c', 'archive_mode=off', '-c', 'logging_collector=off',
            ], cluster);
            db.noForceStop = true;
            db.graceful = async () => {
                const pid = fs.readFileSync(verifiedFile(cluster, 'postmaster.pid'), 'utf8').split(/\r?\n/, 1)[0];
                if (pid !== String(db.child.pid) || db.child.exitCode !== null || db.child.signalCode !== null) {
                    throw new Error('Database process ownership could not be confirmed');
                }
                await runFile(pgCtl, ['stop', '-D', cluster, '-m', 'fast', '-w', '-t', '12'], {
                    cwd: cluster, env, windowsHide: true, timeout: 15_000,
                });
            };
            checkDatabase = () => waitUntilReady(db, databasePort, async () => {
                await runFile(pgIsReady, ['-h', HOST, '-p', String(databasePort), '-t', '2'], {
                    cwd: cluster, env, windowsHide: true, timeout: 3000,
                });
                return true;
            });
        }

        await checkDatabase?.();

        const providerStorageKey = await prepareProviderStorageKey(dataRoot, safeStorage);
        const backend = startChild('API', node, [api], path.dirname(api), {
            NODE_ENV: 'production', PORT: String(apiPort), HOST: HOST,
            DOZU_RUNTIME_PROFILE: 'desktop', DOZU_DESKTOP_DATABASE_URL: database.href,
            DOZU_DESKTOP_PROVIDER_STORAGE_KEY: providerStorageKey,
            DOZU_DESKTOP_UI_ORIGIN: uiOrigin, DOZU_DESKTOP_BOOTSTRAP_TOKEN: capability,
            DOZU_DESKTOP_MANAGED_EMBEDDING: '1',
            EMBEDDING_API_URL: embeddingOrigin, DOZU_EMBEDDING_TOKEN: embeddingToken,
            UPLOAD_DIR: path.join(dataRoot, 'files', 'uploads'),
        }, ['ignore', 'ignore', 'ignore', 'ipc']);
        const frontend = startChild('UI', node, [ui], path.dirname(ui), {
            NODE_ENV: 'production', PORT: String(uiPort), HOSTNAME: HOST,
            DOZU_RUNTIME_PROFILE: 'desktop', DOZU_DESKTOP_UI_ORIGIN: uiOrigin,
            DOZU_DESKTOP_API_ORIGIN: apiOrigin,
        });
        await Promise.all([
            waitUntilReady(backend, apiPort, async () => (await request(apiOrigin, '/health')).status === 200),
            waitUntilReady(frontend, uiPort, async () =>
                (await request(uiOrigin, '/api/desktop/runtime-config')).status === 200),
        ]);
        if (stopping || children.some(record => record.failed || record.child.exitCode !== null
            || record.child.signalCode !== null)) {
            throw new Error('A managed local service exited during startup.');
        }
        running = true;
        const embeddingReady = async () => {
            await waitUntilReady(worker, embeddingPort, async () =>
                (await request(embeddingOrigin, '/health', 'GET', { Authorization: `Bearer ${embeddingToken}` })).status === 200);
            await new Promise((resolve, reject) => {
                backend.child.send('dozu:embedding-ready', error => error ? reject(error) : resolve());
            });
        };
        return { endpoints: { uiOrigin, apiOrigin, capability }, embeddingReady };
    })();

    const workspaceReady = startup.then(({ endpoints }) => endpoints);
    const ready = startup.then(async ({ endpoints, embeddingReady }) => {
        await embeddingReady();
        return endpoints;
    }).catch(async (error) => {
        await stop();
        throw error;
    });
    // Consumers can await the milestones separately without an unhandled rejection.
    void workspaceReady.catch(() => {});
    void ready.catch(() => {});
    return { workspaceReady, ready, stop };
}

module.exports = { startManagedRuntime };
