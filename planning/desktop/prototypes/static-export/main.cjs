// PROTOTYPE, throwaway. Electron main: serves the Next static export from files over a
// custom app:// protocol and (with --check) drives scripted checks against it.
//   electron . --scope=desktop            open the app
//   electron . --scope=desktop --check    run the checks, write logs/check-<scope>.json, exit
const { app, BrowserWindow, protocol, net, session } = require('electron');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { pathToFileURL } = require('url');

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || `--${n}=${d}`).split('=')[1];
const scope = arg('scope', 'desktop');
const CHECK = process.argv.includes('--check');
const ROOT = path.join(__dirname, 'out', scope);
const LOCALES = ['en', 'vi'];
const DEFAULT_LOCALE = 'en';
let lastLocale = DEFAULT_LOCALE; // stand-in for a persisted preference (next-intl's NEXT_LOCALE cookie)

protocol.registerSchemesAsPrivileged([
    { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

// ---- dynamic-route fallback table, built once from the export itself -------------------
// Every export file whose path contains a "_" segment is a placeholder shell for a route tree
// (en/topics/_.html, en/topics/_/settings/anki.html, ...). Build one regex per shell.
const shells = [];
(function scan(dir, rel = '') {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) scan(path.join(dir, e.name), r);
        else if (/\.(html|txt)$/.test(e.name) && r.split('/').some((s) => s === '_' || s === '_.html' || s === '_.txt')) {
            const ext = path.extname(r);
            const noExt = r.slice(0, -ext.length);
            const re = new RegExp('^' + noExt.split('/').map((s) => (s === '_' ? '[^/]+' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/') + '$');
            shells.push({ re, file: r, ext, wild: noExt.split('/').filter((s) => s === '_').length });
        }
    }
})(ROOT);
shells.sort((a, b) => a.wild - b.wild); // most specific (fewest wildcards) first

const MIME = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.txt': 'text/x-component', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
    '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mjs': 'text/javascript', '.map': 'application/json',
};
const requestLog = [];

function resolveFile(pathname, isRsc) {
    const p = decodeURIComponent(pathname).replace(/\/+$/, '') || '/';
    const tryFile = (rel) => {
        const abs = path.join(ROOT, rel);
        if (!abs.startsWith(ROOT)) return null; // traversal guard
        return fs.existsSync(abs) && fs.statSync(abs).isFile() ? abs : null;
    };
    const rel = p.slice(1);
    // 1. exact asset
    if (path.extname(rel) && path.extname(rel) !== '.html') {
        const exact = tryFile(rel);
        if (exact) return { abs: exact, kind: 'asset' };
        // RSC payload: /en/topics/42.txt -> shell
        if (rel.endsWith('.txt')) {
            const base = rel.slice(0, -4);
            const s = shells.find((x) => x.ext === '.txt' && x.re.test(base));
            if (s) return { abs: path.join(ROOT, s.file), kind: 'rsc-shell:' + s.file };
        }
        return null;
    }
    // 2. exact page
    const base = rel.replace(/\.html$/, '');
    if (isRsc) {
        const t = tryFile(base + '.txt');
        if (t) return { abs: t, kind: 'rsc' };
        const s = shells.find((x) => x.ext === '.txt' && x.re.test(base));
        if (s) return { abs: path.join(ROOT, s.file), kind: 'rsc-shell:' + s.file };
    }
    const h = tryFile(base + '.html') || tryFile(path.join(base, 'index.html'));
    if (h) return { abs: h, kind: 'page' };
    // 3. dynamic placeholder shell
    const s = shells.find((x) => x.ext === '.html' && x.re.test(base));
    if (s) return { abs: path.join(ROOT, s.file), kind: 'page-shell:' + s.file };
    return null;
}

function handle(request) {
    const u = new URL(request.url);
    const isRsc = request.headers.get('rsc') === '1' || u.searchParams.has('_rsc');
    const segs = u.pathname.split('/').filter(Boolean);
    let out;
    // middleware emulation: '/', '/home' -> '/<locale>/home'
    if (segs.length === 0 || (!LOCALES.includes(segs[0]) && !path.extname(u.pathname) && segs[0] !== '_next')) {
        const target = `app://dozu/${lastLocale}${u.pathname === '/' ? '' : u.pathname}${u.search}`;
        requestLog.push({ url: u.pathname + u.search, status: 307, via: 'locale-redirect' });
        return new Response(null, { status: 307, headers: { Location: target } });
    }
    if (LOCALES.includes(segs[0]) && !isRsc) lastLocale = segs[0];
    const hit = resolveFile(u.pathname, isRsc);
    if (!hit) {
        requestLog.push({ url: u.pathname + u.search, status: 404 });
        const nf = path.join(ROOT, '404.html');
        return new Response(fs.existsSync(nf) ? fs.readFileSync(nf) : 'not found', {
            status: 404, headers: { 'content-type': MIME['.html'] },
        });
    }
    requestLog.push({ url: u.pathname + u.search, status: 200, via: hit.kind });
    const ext = path.extname(hit.abs);
    // read through net.fetch(file://) so streaming/ranges behave like a normal file load
    return net.fetch(pathToFileURL(hit.abs).toString()).then((r) => {
        const h = new Headers(r.headers);
        h.set('content-type', MIME[ext] || 'application/octet-stream');
        return new Response(r.body, { status: 200, headers: h });
    });
}

// ---- tiny mock backend so axios calls resolve and we can see which URLs the UI asked for ----
function startMockApi() {
    return new Promise((resolve) => {
        const srv = http.createServer((req, res) => {
            apiHits.push(req.method + ' ' + req.url);
            res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
            res.setHeader('Access-Control-Allow-Credentials', 'true');
            res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || 'authorization,content-type');
            res.setHeader('Access-Control-Allow-Methods', '*');
            if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ data: null, success: true }));
        });
        srv.listen(4000, '127.0.0.1', () => resolve(srv));
    });
}
const apiHits = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function record(name, pass, evidence) {
    results.push({ name, pass, evidence });
    console.log(`[check] ${pass ? 'PASS' : 'FAIL'} ${name} :: ${JSON.stringify(evidence)}`);
}

async function runChecks(win) {
    const wc = win.webContents;
    const consoleErrors = [];
    wc.on('console-message', (...a) => {
        const e = a[0] && a[0].message !== undefined ? a[0] : { level: a[1], message: a[2] };
        const lvl = typeof e.level === 'number' ? e.level : ({ error: 3, warning: 2 }[e.level] || 1);
        if (lvl >= 3) consoleErrors.push(String(e.message).slice(0, 300));
    });
    const load = async (url, wait = 2500) => {
        consoleErrors.length = 0;
        await Promise.race([wc.loadURL(url).catch(() => {}), sleep(15000)]);
        await sleep(wait);
    };
    const js = (code) => wc.executeJavaScript(code, true);
    const text = () => js('document.body.innerText.slice(0,400)');
    const url = () => wc.getURL();

    // 0. seed the logged-in learner (identity seam is out of scope here)
    await load('app://dozu/en/proto');
    await js(`localStorage.setItem('user', JSON.stringify({userId:1,email:'a@b.c',username:'u',fullName:'Local Learner',roles:['USER'],permissions:[],avatarUrl:'',isNewUser:false,isActive:true,hasCompletedOnboarding:true,accessToken:'x'})); localStorage.setItem('isLoggedIn','true');`);

    // 1. root + locale redirect (middleware replacement)
    await load('app://dozu/');
    record('root / redirects to default locale', /\/en(\/|$)/.test(await url()), { finalUrl: await url() });
    await load('app://dozu/home');
    record('locale-less /home redirects to /en/home', (await url()).includes('/en/home'), { finalUrl: await url() });

    // 2. images
    await load('app://dozu/en/proto', 3500);
    const imgs = await js(`[...document.querySelectorAll('#proto img')].map(i=>({id:i.id,src:i.currentSrc||i.src,ok:i.complete&&i.naturalWidth>0,w:i.naturalWidth}))`);
    const optimizerUsed = imgs.some((i) => i.src.includes('/_next/image'));
    record('next/image static import renders', imgs.find((i) => i.id === 'img-static')?.ok === true, imgs.find((i) => i.id === 'img-static'));
    record('next/image /public file renders', imgs.find((i) => i.id === 'img-public')?.ok === true, imgs.find((i) => i.id === 'img-public'));
    record('next/image remote URL renders (needs internet)', imgs.find((i) => i.id === 'img-remote')?.ok === true, imgs.find((i) => i.id === 'img-remote'));
    record('no /_next/image optimizer URL used', !optimizerUsed, { srcs: imgs.map((i) => i.src) });

    // 3. deep link + refresh
    for (const loc of ['en', 'vi']) {
        for (const step of ['load', 'refresh']) {
            apiHits.length = 0;
            if (step === 'load') await load(`app://dozu/${loc}/topics/42`, 4000);
            else { consoleErrors.length = 0; wc.reload(); await sleep(4500); }
            const t = await text();
            const sawId = apiHits.some((h) => /\/api\/topics\/42(\?|$|\/)/.test(h));
            record(`deep link /${loc}/topics/42 ${step}`, (await url()).endsWith(`/${loc}/topics/42`) && !/Invalid topicId|404/.test(t) && sawId, {
                url: await url(), apiRequestsForId42: apiHits.filter((h) => h.includes('42')).slice(0, 3), bodyStart: t.slice(0, 80), consoleErrors: consoleErrors.slice(0, 3),
            });
        }
    }
    // deeper dynamic link with two params + nested static tail
    await load('app://dozu/en/quiz/7/history/9', 3000);
    record('deep link /en/quiz/7/history/9 (two params)', (await url()).endsWith('/en/quiz/7/history/9') && !/404/.test(await text()), { url: await url(), bodyStart: (await text()).slice(0, 80), consoleErrors: consoleErrors.slice(0, 2) });

    // 4. locale switch through the real UI (LanguageSwitcher)
    await load('app://dozu/en/proto', 3000);
    const clickAt = async (selectorJs) => {
        const r = await js(`(()=>{const el=${selectorJs};if(!el)return null;const b=el.getBoundingClientRect();return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)}})()`);
        if (!r) return false;
        wc.sendInputEvent({ type: 'mouseMove', x: r.x, y: r.y });
        wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 });
        wc.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 });
        return true;
    };
    const opened = await clickAt(`document.querySelector('#proto button, #proto [role=combobox]')`);
    await sleep(800);
    const clickedVi = await clickAt(`[...document.querySelectorAll('[role=menuitem],[role=option],[cmdk-item]')].find(e=>/Ti\u1ebfng Vi\u1ec7t/.test(e.textContent))`);
    await sleep(2500);
    record('locale switch en -> vi via LanguageSwitcher', (await url()).includes('/vi/proto') && (await js(`document.querySelector('#proto').dataset.locale`)) === 'vi', { opened, clickedVi, url: await url(), locale: await js(`document.querySelector('#proto')?.dataset.locale`) });
    // and back through client-side nav on a deep link, then refresh keeps locale
    wc.reload(); await sleep(3000);
    record('refresh after switch keeps vi', (await url()).includes('/vi/proto') && (await js(`document.querySelector('#proto')?.dataset.locale`)) === 'vi', { url: await url() });

    // 5. client-side navigation (router.push) incl. locale-less target and a dynamic id
    await load('app://dozu/en/home', 3000);
    apiHits.length = 0;
    await js(`window.next.router.push('/en/topics/43')`); await sleep(3500);
    record('client-side router.push /en/topics/43', (await url()).endsWith('/en/topics/43') && apiHits.some((h) => /\/api\/topics\/43/.test(h)), { url: await url(), api: apiHits.filter((h) => h.includes('43')).slice(0, 2), consoleErrors: consoleErrors.slice(0, 2) });
    await js(`window.next.router.push('/progress')`); await sleep(3500);
    record('client-side router.push locale-less /progress', /\/en\/progress$/.test(await url()), { url: await url(), consoleErrors: consoleErrors.slice(0, 2) });

    // 6. sweep every exported page (en), ids substituted
    const pages = [];
    (function w(d, rel = '') { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) w(path.join(d, e.name), r); else if (r.startsWith('en/') && r.endsWith('.html')) pages.push('/' + r.slice(0, -5)); } })(ROOT);
    const sweep = [];
    for (const p of pages) {
        const real = p.replace(/\/_(\/|$)/g, '/5$1');
        await load('app://dozu' + real, 1800);
        const t = (await text()).replace(/\s+/g, ' ');
        const bad = /This page could not be found|Application error|Invalid topicId/.test(t);
        sweep.push({ page: real, url: await url(), bad, errors: consoleErrors.length, hydration: consoleErrors.filter((e) => /#418|#423|#425|ydrat/.test(e)).length, first: consoleErrors[0] || '' });
    }
    record(`sweep ${pages.length} exported pages`, sweep.filter((s) => s.bad).length === 0, { total: pages.length, bad: sweep.filter((s) => s.bad).map((s) => s.page), withConsoleErrors: sweep.filter((s) => s.errors).length, withHydrationErrors: sweep.filter((s) => s.hydration).map((s) => s.page), firstErrors: [...new Set(sweep.map((s) => s.first).filter(Boolean))].slice(0, 5) });

    // 7. a dropped page must 404 cleanly
    await load('app://dozu/en/auth/login', 1500);
    record('dropped page /en/auth/login serves 404', /could not be found|Go Back to Home/.test(await text()) || scope === 'all', { body: (await text()).slice(0, 60) });

    fs.mkdirSync(path.join(__dirname, 'logs'), { recursive: true });
    fs.writeFileSync(path.join(__dirname, 'logs', `check-${scope}.json`), JSON.stringify({ scope, results, sweep, protocolRequests: requestLog.slice(-60) }, null, 2));
}

app.whenReady().then(async () => {
    protocol.handle('app', handle);
    const api = await startMockApi().catch(() => null);
    const win = new BrowserWindow({ width: 1280, height: 900, show: !CHECK, webPreferences: { sandbox: true, contextIsolation: true } });
    if (!CHECK) { win.loadURL('app://dozu/'); return; }
    try { await runChecks(win); } catch (e) { console.log('[check] harness error', e && e.stack); record('harness', false, String(e)); }
    const failed = results.filter((r) => !r.pass).length;
    console.log(`[check] done: ${results.length - failed}/${results.length} passed`);
    api && api.close();
    app.exit(failed ? 1 : 0);
});
