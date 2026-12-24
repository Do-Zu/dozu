import { app, BrowserWindow, clipboard, dialog, ipcMain, net, protocol, safeStorage, session, shell, utilityProcess } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { platformFor } from './platform';
import { APP_ORIGIN, contentSecurityPolicy, createAppResolver, parseByteRange } from './protocol/app-protocol';
import { handleSecretRequest } from './secrets/secret-channel';
import { createSecretVault } from './secrets/secret-vault';
import { resolveCopilotRuntimePath } from './service/copilot-runtime';
import { SIGN_IN_PROVIDERS } from './signin';
import { createSignInController } from './signin/signin-controller';
import { registerSignInIpc } from './signin/signin-ipc';
import { createSignInVault, SignInVault } from './signin/signin-vault';
import { localServiceSpec, resolveEmbeddingModelDir, resolveLocalServiceEntry } from './service/local-service';
import { LocaleStore } from './settings/locale-store';
import { SidecarSupervisor } from './supervisor/sidecar-supervisor';
import { SidecarInfo, SidecarStoppedError } from './supervisor/types';
import { errorPage, startingPage } from './window/error-page';
import { createLeaveGuard } from './window/leave-guard';
import { launchConfigFor } from './window/launch-config';
import { isAllowedNavigation } from './window/navigation';
import { withAppReferer, YOUTUBE_EMBED_URLS } from './window/youtube-referer';

const LOCALES = ['en', 'vi'] as const;
const DEFAULT_LOCALE = 'en';

// --- per-user data folder: resolved by the platform layer before anything else (ADR 0004) ---
const platform = platformFor();
const dataDir = platform.resolveDataDir({
    appDataPath: app.getPath('appData'),
    homeDir: app.getPath('home'),
    override: process.env.DOZU_DATA_DIR,
});
fs.mkdirSync(dataDir, { recursive: true });
app.setPath('userData', path.join(dataDir, 'electron')); // Chromium profile stays with the Learner's data

const logFile = path.join(dataDir, 'logs', 'desktop.log');
fs.mkdirSync(path.dirname(logFile), { recursive: true });
const log = (line: string) => {
    const stamped = `${new Date().toISOString()} ${line}`;
    console.log(stamped);
    try {
        fs.appendFileSync(logFile, stamped + '\n', 'utf8');
    } catch {
        // logging must never take the app down
    }
};

protocol.registerSchemesAsPrivileged([
    { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

const smoke = process.env.DOZU_SMOKE === '1';
const uiDir = path.resolve(process.env.DOZU_UI_DIR ?? path.join(app.getAppPath(), 'ui'));
const devUiUrl = process.env.DOZU_UI_URL; // dev: a running `next dev`, instead of the static export

// --- single instance (acceptance: only one Desktop App per machine/Learner) ---
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
    log('another Dozu instance is already running; exiting');
    app.exit(0);
}

let supervisor: SidecarSupervisor | null = null;
let win: BrowserWindow | null = null;
let stoppingForQuit = false; // the Local Service is being stopped for a quit
let stoppedForQuit = false; // it is stopped: the next quit goes through
let quitRequested = false; // a quit is waiting for the window to close (the page may ask the Learner first)
let localeStore: LocaleStore;
let secretVault: SignInVault; // built once the app is ready; only this process decrypts Provider secrets (ADR 0010)

app.on('second-instance', () => {
    if (win) {
        if (win.isMinimized()) win.restore();
        win.focus();
    }
});

function listFiles(root: string): string[] {
    const out: string[] = [];
    const walk = (dir: string, rel: string) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const r = rel ? `${rel}/${e.name}` : e.name;
            if (e.isDirectory()) walk(path.join(dir, e.name), r);
            else out.push(r);
        }
    };
    if (fs.existsSync(root)) walk(root, '');
    return out;
}

function registerAppProtocol(apiBase: () => string) {
    const resolve = createAppResolver({
        exportFiles: { root: uiDir, files: listFiles(uiDir) },
        locales: LOCALES,
        defaultLocale: DEFAULT_LOCALE,
        getLocale: () => localeStore.get(),
        // a document load with an explicit locale is also a stored choice (the language switcher
        // additionally calls dozu.setLocale directly)
        onLocaleServed: (l) => localeStore.set(l),
    });
    protocol.handle('app', async (request) => {
        const r = resolve(new URL(request.url), { rsc: request.headers.get('rsc') === '1' });
        const base = apiBase();
        const headers: Record<string, string> = base ? { 'content-security-policy': contentSecurityPolicy(base) } : {};
        if (r.kind === 'redirect') return new Response(null, { status: 307, headers: { ...headers, location: r.location } });
        if (r.kind === 'bad-request') return new Response('bad request', { status: 400 });
        const file = r.file;
        if (!file) return new Response('not found', { status: r.kind === 'not-found' ? 404 : 500, headers: { 'content-type': r.contentType } });
        const range = r.kind === 'file' ? parseByteRange(request.headers.get('range'), fs.statSync(file).size) : null;
        if (range === 'unsatisfiable') return new Response(null, { status: 416, headers: { 'content-range': `bytes */${fs.statSync(file).size}` } });
        if (range) {
            // net.fetch(file://) ignores Range here, so answer 206 ourselves; media and PDFs need it to seek
            const size = fs.statSync(file).size;
            const body = Readable.toWeb(fs.createReadStream(file, { start: range.start, end: range.end })) as unknown as ReadableStream;
            return new Response(body, {
                status: 206,
                headers: {
                    ...headers,
                    'content-type': r.contentType,
                    'content-range': `bytes ${range.start}-${range.end}/${size}`,
                    'content-length': String(range.end - range.start + 1),
                    'accept-ranges': 'bytes',
                },
            });
        }
        const res = await net.fetch(pathToFileURL(file).toString());
        const h = new Headers(res.headers);
        for (const [k, v] of Object.entries(headers)) h.set(k, v);
        h.set('content-type', r.contentType);
        h.set('accept-ranges', 'bytes');
        return new Response(res.body, { status: r.kind === 'not-found' ? 404 : 200, headers: h });
    });
}

function createWindow(): BrowserWindow {
    const w = new BrowserWindow({
        width: 1280,
        height: 860,
        show: !smoke,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
        },
    });
    w.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https:\/\//.test(url)) void shell.openExternal(url);
        return { action: 'deny' };
    });
    // The page cancels `beforeunload` while a generation streams (the result is not saved). Without an answer here
    // Electron silently keeps the page, so the window could not be closed: ask the Learner instead.
    w.webContents.on(
        'will-prevent-unload',
        createLeaveGuard({
            getLocale: () => localeStore.get(),
            showMessageBox: (options) => dialog.showMessageBoxSync(w, options),
            onStay: () => {
                quitRequested = false; // a quit waiting on this window is cancelled
            },
        }),
    );
    w.webContents.on('will-navigate', (e, url) => {
        if (isAllowedNavigation(url, devUiUrl)) return;
        e.preventDefault();
        if (/^https:\/\//.test(url)) void shell.openExternal(url);
    });
    return w;
}

function replaceWindow(next: BrowserWindow) {
    const old = win;
    win = next;
    next.on('closed', () => {
        if (win === next) win = null;
    });
    old?.destroy();
}

function showStatus(url: string) {
    const w = createWindow();
    replaceWindow(w);
    void w.loadURL(url);
}

async function startLocalService(): Promise<void> {
    supervisor = new SidecarSupervisor(
        localServiceSpec({
            utilityProcess,
            entry: resolveLocalServiceEntry(app.getAppPath()),
            dataDir,
            log,
            embeddingModelDir: resolveEmbeddingModelDir({ isPackaged: app.isPackaged, resourcesPath: process.resourcesPath }),
            copilotRuntimePath: resolveCopilotRuntimePath({ isPackaged: app.isPackaged, resourcesPath: process.resourcesPath }),
            extraOrigins: devUiUrl ? [new URL(devUiUrl).origin] : [],
            // the Local Service asks for Provider secrets here (never in its env or arguments); nothing reaches the renderer
            onMessage: async (message, reply) => {
                const answer = await handleSecretRequest(secretVault, message);
                if (answer) reply(answer);
            },
        }),
        { log, ...(smoke && process.env.DOZU_SMOKE_FAST ? { readyTimeoutMs: 8000, backoffMs: [100], maxStartAttempts: 2 } : {}) },
    );
    const sup = supervisor;
    let ready = false;
    sup.on('state', (info: SidecarInfo) => {
        log(`local-service state=${info.state} restarts=${info.restarts}${info.lastError ? ` error=${info.lastError}` : ''}`);
        if (info.state === 'failed' && ready) showFailure(info.lastError ?? 'the local service stopped');
        if (info.state === 'ready') ready = true;
    });
    try {
        await sup.start();
        openApp();
    } catch (e) {
        if (e instanceof SidecarStoppedError) return; // quitting: no error page
        showFailure((e as Error).message);
    }
}

function openApp() {
    const w = createWindow();
    replaceWindow(w);
    void w.loadURL(devUiUrl ?? `${APP_ORIGIN}/`);
}

function showFailure(detail: string) {
    log(`showing start error: ${detail}`);
    showStatus(errorPage(detail, logFile));
}

async function stopLocalService() {
    const s = supervisor;
    supervisor = null;
    await s?.stop();
}

app.on('before-quit', (e) => {
    if (stoppedForQuit) return;
    e.preventDefault();
    if (stoppingForQuit) return; // app.quit() runs again when the Local Service is stopped
    // Close the window first: if a generation is streaming, the page asks the Learner (see leave-guard.ts) and a "stay"
    // cancels the quit before the Local Service is stopped under it.
    const w = win;
    if (w && !w.isDestroyed()) {
        quitRequested = true;
        w.close();
        return;
    }
    stoppingForQuit = true;
    void stopLocalService().finally(() => {
        stoppedForQuit = true;
        app.quit();
    });
});
app.on('window-all-closed', () => {
    if (platform.quitWhenAllWindowsClosed || quitRequested) app.quit();
});

// The preload asks for the Local Service address and the per-launch token. Answered for the Dozu UI's top frame only,
// never written to disk or logged; the token is not on the renderer's command line.
ipcMain.on('dozu:launch-config', (e) => {
    e.returnValue = launchConfigFor({
        frameUrl: e.senderFrame?.url,
        isMainFrame: !!e.senderFrame && e.senderFrame === e.sender.mainFrame,
        devUiUrl,
        apiBase: supervisor?.info().baseUrl ?? '',
        token: supervisor?.launchToken ?? '',
    });
});
ipcMain.on('dozu:set-locale', (_e, locale: unknown) => {
    if (typeof locale === 'string') localeStore.set(locale);
});
// quit and retry belong to the error screen (a data: page loaded by main); app:// pages may not call them
const fromErrorPage = (e: Electron.IpcMainEvent) => !!e.senderFrame?.url.startsWith('data:text/html');
let retrying = false;
ipcMain.on('dozu:quit', (e) => {
    if (fromErrorPage(e)) app.quit();
});
ipcMain.on('dozu:retry', (e) => {
    if (!fromErrorPage(e) || retrying) return; // one retry at a time, or a second supervisor would be orphaned
    retrying = true;
    void (async () => {
        try {
            showStatus(startingPage());
            await stopLocalService();
            await startLocalService();
        } finally {
            retrying = false;
        }
    })();
});

if (gotLock) {
    void app.whenReady().then(async () => {
        localeStore = new LocaleStore(dataDir, LOCALES, DEFAULT_LOCALE);
        secretVault = createSignInVault({
            vault: createSecretVault({ safeStorage, file: path.join(dataDir, 'provider-secrets.json') }),
            providers: SIGN_IN_PROVIDERS,
            dataDir,
        });
        registerSignInIpc({
            ipcMain,
            controller: createSignInController({ vault: secretVault, providers: SIGN_IN_PROVIDERS, dataDir }),
            openExternal: (url) => shell.openExternal(url),
            writeClipboard: (text) => clipboard.writeText(text),
            devUiUrl,
        });
        log(`Dozu starting; data dir ${dataDir}; platform ${platform.id}`);
        registerAppProtocol(() => supervisor?.info().baseUrl ?? '');
        // only the UI may use the camera/microphone (recording a material) and write to the clipboard
        // (copy buttons; reading it is not granted); nothing else is granted
        const uiPermissions = ['media', 'clipboard-sanitized-write'];
        session.defaultSession.setPermissionRequestHandler((wc, permission, cb) =>
            cb(uiPermissions.includes(permission) && wc.getURL().startsWith(APP_ORIGIN + '/')),
        );
        session.defaultSession.webRequest.onBeforeSendHeaders({ urls: YOUTUBE_EMBED_URLS }, (details, callback) =>
            callback({ requestHeaders: withAppReferer(details.requestHeaders) }),
        );
        showStatus(startingPage());
        await startLocalService();
        if (smoke) {
            const { runSmoke } = await import('./smoke');
            await runSmoke({ getWindow: () => win, getSupervisor: () => supervisor, dataDir, localeStore, uiDir });
        }
    });
}
