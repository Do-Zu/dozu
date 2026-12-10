// Scripted end-to-end check, run by `pnpm --filter dozu-desktop smoke`. Not part of normal use.
import { app } from 'electron';
import fs from 'node:fs';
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
    if (process.env.DOZU_SMOKE_OUT) fs.writeFileSync(process.env.DOZU_SMOKE_OUT, JSON.stringify({ scenario, port, results }, null, 2));
    console.log(`[smoke] ${scenario}: ${results.length - failed}/${results.length} passed`);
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

    // crash and restart
    const oldPid = sup.pid;
    if (oldPid) process.kill(oldPid);
    const back = await waitFor(() => sup.info().restarts >= 1 && sup.info().state === 'ready' && sup.pid !== oldPid, 30000);
    record('Local Service is restarted after it crashes (same port)', !!back && sup.info().port === info.port, { oldPid, newPid: sup.pid, info: sup.info() });
    const after = await js<boolean>(`fetch(window.dozu.apiBase + '/health', { headers: { 'x-dozu-launch-token': window.dozu.launchToken } }).then(r => r.ok).catch(() => false)`);
    record('renderer still reaches the restarted service on the old address', after === true, { after });
}
