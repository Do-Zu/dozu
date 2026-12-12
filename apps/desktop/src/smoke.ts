// Scripted end-to-end check, run by `pnpm --filter dozu-desktop smoke`. Not part of normal use.
import { app } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import type { BrowserWindow } from 'electron';
import type { LocaleStore } from './settings/locale-store';
import type { SidecarSupervisor } from './supervisor/sidecar-supervisor';

interface Ctx {
    getWindow(): BrowserWindow | null;
    getSupervisor(): SidecarSupervisor | null;
    dataDir: string;
    localeStore: LocaleStore;
    uiDir: string;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const results: { name: string; pass: boolean; evidence: unknown }[] = [];
const record = (name: string, pass: boolean, evidence: unknown) => {
    results.push({ name, pass, evidence });
    console.log(`[smoke] ${pass ? 'PASS' : 'FAIL'} ${name} :: ${JSON.stringify(evidence)}`);
};

const skipped: { name: string; reason: string }[] = [];
// A check that could not run on this machine. Reported, but neither a pass nor a failure.
const skip = (name: string, reason: string) => {
    skipped.push({ name, reason });
    console.log(`[smoke] SKIP ${name} :: ${reason}`);
};

async function waitFor<T>(fn: () => T | Promise<T>, ms = 20000): Promise<T | undefined> {
    const t = Date.now();
    while (Date.now() - t < ms) {
        try {
            const v = await fn();
            if (v) return v;
        } catch {
            // keep waiting
        }
        await sleep(200);
    }
    return undefined;
}

export async function runSmoke(ctx: Ctx) {
    const scenario = process.env.DOZU_SMOKE_SCENARIO ?? 'normal';
    try {
        if (scenario === 'failure') await failure(ctx);
        else if (scenario === 'hold') await hold(ctx);
        else await normal(ctx);
    } catch (e) {
        record('harness', false, String((e as Error).stack ?? e));
    }
    const failed = results.filter((r) => !r.pass).length;
    const port = ctx.getSupervisor()?.info().port ?? 0;
    if (process.env.DOZU_SMOKE_OUT) fs.writeFileSync(process.env.DOZU_SMOKE_OUT, JSON.stringify({ scenario, port, results, skipped }, null, 2));
    console.log(`[smoke] ${scenario}: ${results.length - failed}/${results.length} passed${skipped.length ? `, ${skipped.length} skipped` : ''}`);
    // a real quit, so before-quit stops the Local Service; smoke.cjs then checks the port is closed
    app.once('will-quit', () => app.exit(failed ? 1 : 0));
    app.quit();
}

// Waits for a second launch of the app and checks the first instance is told about it.
async function hold(ctx: Ctx) {
    let second = 0;
    app.on('second-instance', () => second++);
    await waitFor(() => ctx.getSupervisor()?.info().state === 'ready', 40000);
    console.log('[smoke] hold: ready, waiting for a second launch');
    await waitFor(() => second > 0, 30000);
    record('first instance is told when a second one is launched', second > 0, { secondInstanceEvents: second });
    record('only one Local Service process was started', ctx.getSupervisor()?.info().restarts === 0, ctx.getSupervisor()?.info());
}

async function failure(ctx: Ctx) {
    const text = await waitFor(async () => {
        const w = ctx.getWindow();
        const t = w ? await w.webContents.executeJavaScript('document.body && document.body.innerText') : '';
        return /could not start its local service/.test(t) ? t : '';
    }, 40000);
    record('failed start shows a clear error page', !!text, { text: String(text ?? '').slice(0, 200) });
    const info = ctx.getSupervisor()?.info();
    record('supervisor state is failed with a reason', info?.state === 'failed' && !!info.lastError, info);
}

async function normal(ctx: Ctx) {
    const w = await waitFor(() => {
        const win = ctx.getWindow();
        return win && win.webContents.getURL().startsWith('app://dozu/') ? win : null;
    }, 40000);
    if (!w) return record('UI loads over app://dozu after the service is ready', false, { url: ctx.getWindow()?.webContents.getURL() });
    const wc = w.webContents;
    await sleep(2500);
    const js = <T>(code: string) => wc.executeJavaScript(code, true) as Promise<T>;
    const sup = ctx.getSupervisor()!;
    const info = sup.info();

    record('UI loads over app://dozu after the service is ready', /^app:\/\/dozu\/(en|vi)(\/|$)/.test(wc.getURL()), { url: wc.getURL(), state: info.state });
    const dozu = await js<{ apiBase: string; launchToken: string }>('({apiBase: window.dozu && window.dozu.apiBase, launchToken: window.dozu && window.dozu.launchToken})');
    record('API base is a runtime value from preload (the port chosen at launch)', dozu.apiBase === info.baseUrl && info.port > 1024 && dozu.launchToken === sup.launchToken, { apiBase: dozu.apiBase, port: info.port });

    const cors = await js<{ ok: boolean; status?: number; err?: string }>(
        `fetch(window.dozu.apiBase + '/health', { headers: { 'x-dozu-launch-token': window.dozu.launchToken } }).then(r => ({ ok: r.ok, status: r.status })).catch(e => ({ ok: false, err: String(e) }))`,
    );
    // x-dozu-launch-token is a non-simple header, so this also exercises the CORS preflight
    record('Local Service allows the app://dozu origin in CORS (preflighted request)', cors.ok === true, cors);
    const noCors = await js<{ ok: boolean; err?: string }>(`fetch(window.dozu.apiBase + '/health').then(r => ({ ok: r.ok })).catch(e => ({ ok: false, err: String(e) }))`);
    record('Local Service rejects /health without the launch token', noCors.ok === false, noCors);
    const apiCall = (headers: string) =>
        js<{ status: number; err?: string }>(`fetch(window.dozu.apiBase + '/api/learner', { headers: ${headers} }).then(r => ({ status: r.status })).catch(e => ({ status: 0, err: String(e) }))`);
    const apiWithout = await apiCall('{}');
    const apiWrong = await apiCall(`{ 'x-dozu-launch-token': 'wrong' }`);
    const apiWith = await apiCall(`{ 'x-dozu-launch-token': window.dozu.launchToken }`);
    record('every /api route needs the launch token (without or wrong: 401)', apiWithout.status === 401 && apiWrong.status === 401, { apiWithout, apiWrong });
    record('/api answers the UI when it sends the launch token', apiWith.status === 200, apiWith);

    const rel = await js<string[]>(`(async () => { const w = new Worker('/pdf.worker.min.mjs', { type: 'module' }); w.terminate(); return ['ok']; })().catch(e => [String(e)])`);
    record('pdf worker is served from the app, not unpkg', rel[0] === 'ok' && !(await js<string>('document.documentElement.outerHTML')).includes('unpkg.com'), rel);
    const pdfAsset = await js<number>(`fetch('/pdf.worker.min.mjs').then(r => r.status)`);
    record('pdf.worker.min.mjs resolves under app://dozu', pdfAsset === 200, { status: pdfAsset });

    const ranged = await js<{ status: number; range: string | null; len: number }>(`fetch('/pdf.worker.min.mjs', { headers: { Range: 'bytes=0-99' } }).then(async r => ({ status: r.status, range: r.headers.get('content-range'), len: (await r.arrayBuffer()).byteLength }))`);
    record('Range requests get a 206 partial response', ranged.status === 206 && ranged.len === 100, ranged);

    // data dir
    const logDirOk = await waitFor(() => fs.existsSync(path.join(ctx.dataDir, 'logs')), 5000);
    record('Local Service and app use the per-user data dir (Unicode path)', !!logDirOk && /[^\u0000-\u007f]/.test(ctx.dataDir), { dataDir: ctx.dataDir, entries: fs.readdirSync(ctx.dataDir) });

    // locale stored
    await js(`window.dozu.setLocale('vi')`);
    await sleep(300);
    const stored = JSON.parse(fs.readFileSync(path.join(ctx.dataDir, 'settings.json'), 'utf8'));
    record('locale is stored in settings.json by setLocale', stored.locale === 'vi' && ctx.localeStore.get() === 'vi', stored);
    await wc.loadURL('app://dozu/');
    await sleep(500);
    record('locale-less / redirects to the stored locale', wc.getURL().startsWith('app://dozu/vi'), { url: wc.getURL() });
    ctx.localeStore.set('en');

    await storedPdf(js);

    await embeddingInLocalService(ctx);

    await providerSecretsBeforeRestart(ctx);

    // crash and restart
    const oldPid = sup.pid;
    if (oldPid) process.kill(oldPid);
    const back = await waitFor(() => sup.info().restarts >= 1 && sup.info().state === 'ready' && sup.pid !== oldPid, 30000);
    record('Local Service is restarted after it crashes (same port)', !!back && sup.info().port === info.port, { oldPid, newPid: sup.pid, info: sup.info() });
    const after = await js<boolean>(`fetch(window.dozu.apiBase + '/health', { headers: { 'x-dozu-launch-token': window.dozu.launchToken } }).then(r => r.ok).catch(() => false)`);
    record('renderer still reaches the restarted service on the old address', after === true, { after });

    await providerSecretsAfterRestart(ctx);
}

// ---- A PDF uploaded and read back by the UI through signed local file URLs ----

/** The requests apps/web makes for a PDF, from the real renderer, so CORS, the launch token and the CSP all apply. */
async function storedPdf(js: <T>(code: string) => Promise<T>) {
    const r = await js<{ err?: string; putWithout?: number; putWith?: number; getWithout?: number; getWith?: number; sameBytes?: boolean; blobRead?: number }>(
        `(async () => {
            const api = window.dozu.apiBase + '/api';
            const token = { 'x-dozu-launch-token': window.dozu.launchToken };
            const pdf = new Blob(['%PDF-1.4 smoke'], { type: 'application/pdf' });
            const data = async (res) => (await res.json()).data;
            const target = await data(await fetch(api + '/upload/presigned-url', {
                method: 'POST',
                headers: { ...token, 'content-type': 'application/json' },
                body: JSON.stringify({ fileName: 'Bài giảng smoke.pdf', fileSize: pdf.size, fileType: '.pdf', contentType: pdf.type }),
            }));
            const put = (headers) => fetch(target.uploadUrl, { method: 'PUT', headers, body: pdf }).then((res) => res.status);
            const putWithout = await put({ 'content-type': pdf.type });
            const putWith = await put({ 'content-type': pdf.type, ...token });
            const link = (await data(await fetch(api + '/upload/file/' + encodeURIComponent(target.fileKey) + '/download-url', { headers: token }))).downloadUrl;
            const getWithout = await fetch(link).then((res) => res.status);
            const read = await fetch(link, { cache: 'no-store', headers: { Accept: 'application/pdf, */*', ...token } });
            const blob = await read.blob();
            const sameBytes = (await blob.text()) === (await pdf.text());
            // pdf.js reads the blob: URL with XHR, which the CSP must allow
            const blobRead = await new Promise((resolve) => {
                const xhr = new XMLHttpRequest();
                xhr.onload = () => resolve(xhr.status);
                xhr.onerror = () => resolve(0);
                xhr.open('GET', URL.createObjectURL(blob));
                xhr.send();
            });
            return { putWithout, putWith, getWithout, getWith: read.status, sameBytes, blobRead };
        })().catch((e) => ({ err: String(e) }))`,
    );
    record('a PDF uploads and reads back through signed file URLs with the launch token, 401 without', r.putWithout === 401 && r.putWith === 200 && r.getWithout === 401 && r.getWith === 200 && r.sameBytes === true, r);
    record('the CSP lets pdf.js read the blob: URL of the loaded PDF', r.blobRead === 200, { status: r.blobRead });
}

// ---- Embeddings in the Local Service (issue #82, ADR 0006): onnxruntime-node in a worker thread of the real utilityProcess ----

const EM = 'embeddings:';

interface PythonReference {
    single: { text: string; vector: number[] }[];
}

async function embeddingInLocalService(ctx: Ctx) {
    try {
        const refFile = path.resolve(app.getAppPath(), '..', 'api', 'src', 'embedding', '__tests__', 'fixtures', 'python-reference.json');
        const ref = JSON.parse(fs.readFileSync(refFile, 'utf8')) as PythonReference;
        const sample = ref.single.find((r) => r.text.normalize('NFD') !== r.text && r.text.length > 40);
        if (!sample) return record(`${EM} reference fixture has a Vietnamese sample`, false, { refFile });

        const before = await callApi(ctx, 'GET', '/api/v1/embedding/status');
        record(`${EM} the model is not loaded at start-up (lazy)`, before.status === 200 && before.json?.data?.state === 'idle', { status: before.status, data: before.json?.data });

        // the first call loads the model; /health must keep answering quickly meanwhile, so the load is off the main thread
        const sup = ctx.getSupervisor()!;
        let done = false;
        const started = Date.now();
        const first = callApi(ctx, 'POST', '/api/v1/embedding/text', { text: sample.text }).finally(() => (done = true));
        let slowest = 0;
        let probes = 0;
        while (!done) {
            const t = Date.now();
            await fetch(`${sup.info().baseUrl}/health`, { headers: { 'x-dozu-launch-token': sup.launchToken } }).catch(() => undefined);
            slowest = Math.max(slowest, Date.now() - t);
            probes++;
            await sleep(25);
        }
        const res = await first;
        const loadMs = Date.now() - started;
        if (res.status === 503 && /missing/.test(res.text)) {
            skip(`${EM} embed a string inside the real utilityProcess`, `no model files for the Local Service (run pnpm --filter api-services model:fetch): ${res.json?.message ?? res.text}`);
            return;
        }
        const vector: number[] = res.json?.data?.embedding ?? [];
        const cos = vector.reduce((s, x, i) => s + x * sample.vector[i], 0);
        record(`${EM} POST /api/v1/embedding/text embeds Vietnamese inside the utilityProcess, equal to the Python service's vector`, res.status === 200 && vector.length === 384 && cos > 0.9999999, {
            status: res.status,
            model: res.json?.data?.model,
            dimensions: vector.length,
            cosineToPython: cos,
            firstCallMs: loadMs,
            error: res.status === 200 ? undefined : res.text.slice(0, 300),
        });
        record(`${EM} /health keeps answering while the model loads (inference is off the main thread)`, probes > 0 && slowest < 500, { probes, slowestHealthMs: slowest, loadMs });

        const nfd = await callApi(ctx, 'POST', '/api/v1/embedding/text', { text: sample.text.normalize('NFD') });
        const nfdVector: number[] = nfd.json?.data?.embedding ?? [];
        const nfdCos = nfdVector.reduce((s, x, i) => s + x * sample.vector[i], 0);
        record(`${EM} decomposed (NFD) Vietnamese gives the same vector (text is normalized to NFC)`, nfd.status === 200 && nfdCos > 0.9999999, { status: nfd.status, cosineToPython: nfdCos });

        const after = await callApi(ctx, 'GET', '/api/v1/embedding/status');
        record(`${EM} the model is ready after first use`, after.json?.data?.state === 'ready' && !after.json?.data?.lastError, after.json?.data);
    } catch (e) {
        record(`${EM} embed a string inside the real utilityProcess`, false, String((e as Error).stack ?? e));
    }
}

// ---- Provider Connection secrets (issue #79, ADR 0010), against the real safeStorage and the real Local Service ----

interface ProviderSmokeState {
    server: http.Server;
    key: string;
    baseUrl: string;
    connectionId?: string;
    /** Requests the fake Provider answered with 200 because the right key arrived. */
    authorized: number;
    rejected: number;
    secretsFile: string;
}
let provider: ProviderSmokeState | undefined;
const PS = 'provider secrets:';

const hasBytes = (haystack: Buffer, needles: Buffer[]) => needles.some((n) => haystack.includes(n));
const keyNeedles = (key: string) => [Buffer.from(key, 'utf8'), Buffer.from(key, 'utf16le')];

/** Looks for `key` in every file under `dir`. Files over `maxBytes` are skipped and listed; unreadable ones too. */
function scanForKey(dir: string, key: string, maxBytes = 512 * 1024 * 1024) {
    const needles = keyNeedles(key);
    const found: string[] = [];
    const skippedFiles: string[] = [];
    let files = 0;
    let bytes = 0;
    const walk = (d: string) => {
        let entries: fs.Dirent[];
        try {
            entries = fs.readdirSync(d, { withFileTypes: true });
        } catch {
            return;
        }
        for (const e of entries) {
            const p = path.join(d, e.name);
            if (e.isDirectory()) walk(p);
            else if (e.isFile()) {
                try {
                    if (fs.statSync(p).size > maxBytes) {
                        skippedFiles.push(`${path.relative(dir, p)} (too large)`);
                        continue;
                    }
                    const buf = fs.readFileSync(p);
                    files++;
                    bytes += buf.length;
                    if (hasBytes(buf, needles)) found.push(path.relative(dir, p));
                } catch (err) {
                    skippedFiles.push(`${path.relative(dir, p)} (${(err as NodeJS.ErrnoException).code ?? 'unreadable'})`);
                }
            }
        }
    };
    walk(dir);
    return { found, files, bytes, skippedFiles };
}

/** A tiny OpenAI-compatible server: GET /v1/models answers only when the Authorization header carries the test key. */
function startFakeProvider(key: string): Promise<ProviderSmokeState> {
    return new Promise((resolve, reject) => {
        const state = { key, authorized: 0, rejected: 0 } as ProviderSmokeState;
        state.server = http.createServer((req, res) => {
            const url = (req.url ?? '').split('?')[0];
            if (req.method === 'GET' && url === '/v1/models') {
                if (req.headers.authorization === `Bearer ${key}`) {
                    state.authorized++;
                    res.writeHead(200, { 'content-type': 'application/json' });
                    res.end(JSON.stringify({ object: 'list', data: [{ id: 'smoke-model', object: 'model' }] }));
                } else {
                    state.rejected++;
                    res.writeHead(401, { 'content-type': 'application/json' });
                    res.end(JSON.stringify({ error: { message: 'bad key' } }));
                }
                return;
            }
            res.writeHead(404);
            res.end();
        });
        state.server.once('error', reject);
        state.server.listen(0, '127.0.0.1', () => {
            state.baseUrl = `http://127.0.0.1:${(state.server.address() as AddressInfo).port}/v1`;
            resolve(state);
        });
    });
}

const closeServer = (server: http.Server) =>
    new Promise<void>((r) => {
        server.close(() => r());
        server.closeAllConnections();
    });

interface ApiAnswer {
    status: number;
    text: string;
    json: any;
}
/** One call to the Local Service with the launch token, made from the main process. */
async function callApi(ctx: Ctx, method: string, route: string, body?: unknown): Promise<ApiAnswer> {
    const sup = ctx.getSupervisor()!;
    const r = await fetch(`${sup.info().baseUrl}${route}`, {
        method,
        headers: { 'x-dozu-launch-token': sup.launchToken, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(30000),
    });
    const text = await r.text();
    let json: any;
    try {
        json = JSON.parse(text);
    } catch {
        json = undefined;
    }
    return { status: r.status, text, json };
}

const readSecretsFile = (file: string): { raw: Buffer; json: any } | undefined => {
    try {
        const raw = fs.readFileSync(file);
        let json: any;
        try {
            json = JSON.parse(raw.toString('utf8'));
        } catch {
            json = undefined;
        }
        return { raw, json };
    } catch {
        return undefined;
    }
};

async function providerSecretsBeforeRestart(ctx: Ctx) {
    try {
        const key = `sk-smoke-${crypto.randomBytes(16).toString('hex')}`;
        provider = await startFakeProvider(key);
        const p = provider;
        p.secretsFile = path.join(ctx.dataDir, 'provider-secrets.json');

        const added = await callApi(ctx, 'POST', '/api/ai/connections', { kind: 'openai-compatible', label: 'Smoke provider', baseUrl: p.baseUrl, apiKey: key });
        if (added.status === 503 && added.text.includes('SECRET_STORAGE_UNAVAILABLE')) {
            skip(`${PS} add, encrypt, restart and remove an API-key connection`, 'safeStorage cannot encrypt on this machine (503 SECRET_STORAGE_UNAVAILABLE); nothing was stored');
            await closeServer(p.server);
            provider = undefined;
            return;
        }
        const connectionId: string | undefined = added.json?.data?.connection?.id;
        p.connectionId = connectionId;
        record(`${PS} POST /api/ai/connections with a key answers 201 and a connection id`, added.status === 201 && !!connectionId, { status: added.status, id: connectionId, providerCallsWithKey: p.authorized });
        if (!connectionId) return;
        record(`${PS} the add response does not contain the key`, !added.text.includes(key), { bytes: added.text.length });

        const file = readSecretsFile(p.secretsFile);
        const entry = file?.json?.entries?.[connectionId];
        record(
            `${PS} provider-secrets.json exists, is version 1 and holds an encrypted entry, not the key`,
            !!file && file.json?.version === 1 && typeof entry?.cipher === 'string' && entry.cipher.length > 0 && !hasBytes(file.raw, keyNeedles(key)),
            { exists: !!file, version: file?.json?.version, entryIds: Object.keys(file?.json?.entries ?? {}), cipherLength: entry?.cipher?.length, hint: entry?.hint, bytes: file?.raw.length },
        );

        const db = scanForKey(path.join(ctx.dataDir, 'database'), key);
        const logs = scanForKey(path.join(ctx.dataDir, 'logs'), key);
        record(`${PS} the key is absent from every file in <data dir>/database and <data dir>/logs`, db.found.length === 0 && logs.found.length === 0, {
            database: { files: db.files, bytes: db.bytes, found: db.found, skipped: db.skippedFiles },
            logs: { files: logs.files, bytes: logs.bytes, found: logs.found, skipped: logs.skippedFiles },
        });

        const list = await callApi(ctx, 'GET', '/api/ai/connections');
        const view = (list.json?.data?.connections as any[] | undefined)?.find((c) => c.id === connectionId);
        record(`${PS} GET /api/ai/connections shows keyHint, status ok and isDefault, without the key`, list.status === 200 && view?.keyHint === `…${key.slice(-4)}` && view?.status === 'ok' && view?.isDefault === true && !list.text.includes(key), {
            status: list.status,
            keyHint: view?.keyHint,
            connStatus: view?.status,
            isDefault: view?.isDefault,
            secretStorage: list.json?.data?.secretStorage,
        });

        const sel = await callApi(ctx, 'PUT', '/api/ai/selection', { connectionId, modelId: 'smoke-model' });
        record(`${PS} PUT /api/ai/selection accepts the connection and model`, sel.status === 200 && !sel.text.includes(key), { status: sel.status });

        const models = await callApi(ctx, 'GET', '/api/ai/models');
        const entryModels = (models.json?.data?.connections as any[] | undefined)?.find((c) => c.connectionId === connectionId);
        record(`${PS} GET /api/ai/models lists smoke-model for the connection, so the service got the key back from main`, models.status === 200 && !!entryModels?.models?.some((m: any) => m.id === 'smoke-model') && !models.text.includes(key), {
            status: models.status,
            models: entryModels?.models,
            error: entryModels?.error,
            providerCallsWithKey: p.authorized,
        });
    } catch (e) {
        record(`${PS} before the restart`, false, String((e as Error).stack ?? e));
    }
}

async function providerSecretsAfterRestart(ctx: Ctx) {
    const p = provider;
    if (!p) return; // skipped (no safeStorage), or the first part already failed and reported
    try {
        const id = p.connectionId;
        if (!id) return;
        const before = p.authorized;
        const models = await callApi(ctx, 'GET', '/api/ai/models');
        const entryModels = (models.json?.data?.connections as any[] | undefined)?.find((c) => c.connectionId === id);
        record(
            `${PS} after the Local Service restarted, /api/ai/models still lists smoke-model (the new process got the key from main)`,
            models.status === 200 && !!entryModels?.models?.some((m: any) => m.id === 'smoke-model') && p.authorized > before && !models.text.includes(p.key),
            { status: models.status, models: entryModels?.models, error: entryModels?.error, newProviderCallsWithKey: p.authorized - before },
        );

        const del = await callApi(ctx, 'DELETE', `/api/ai/connections/${id}`);
        const file = readSecretsFile(p.secretsFile);
        const stillThere = Object.prototype.hasOwnProperty.call(file?.json?.entries ?? {}, id);
        const list = await callApi(ctx, 'GET', '/api/ai/connections');
        const left = (list.json?.data?.connections as any[] | undefined)?.some((c) => c.id === id);
        record(`${PS} DELETE removes the connection and its entry from provider-secrets.json`, del.status === 200 && !!file && !stillThere && left === false && !hasBytes(file.raw, keyNeedles(p.key)), {
            deleteStatus: del.status,
            fileEntryIds: Object.keys(file?.json?.entries ?? {}),
            connectionStillListed: left,
        });
    } catch (e) {
        record(`${PS} after the restart`, false, String((e as Error).stack ?? e));
    } finally {
        await closeServer(p.server).catch(() => undefined);
        provider = undefined;
    }
}
