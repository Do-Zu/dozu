const { app, BrowserWindow, dialog, safeStorage, session } = require('electron');
const { request } = require('./localHttp.cjs');
const { startManagedRuntime } = require('./supervisor.cjs');
const { verifyInstalledRuntime } = require('./installedRuntime.cjs');
const { resolvePrivateDataRoot, ensurePrivateDirectory } = require('./windowsStorage.cjs');
const path = require('node:path');

const ELECTRON_VERSION = '45.2.3';
const SESSION_COOKIE = 'dozu_desktop_session';
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
let managedRuntime;
let quitting = false;
let shutdownComplete = false;

function loopbackOrigin(value) {
    const port = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(value ?? '')?.[1];
    if (!port || Number(port) > 65535 || port === '80' || value !== `http://127.0.0.1:${port}`) {
        throw new Error('Local service origins must use 127.0.0.1 and explicit ports.');
    }
    return value;
}

function configureStorage() {
    const expected = resolvePrivateDataRoot();
    if (!app.isPackaged && process.env.DOZU_DATA_DIR && path.relative(expected, process.env.DOZU_DATA_DIR) !== '') {
        throw new Error('The provisioned desktop data directory does not match Local AppData.');
    }

    app.setPath('userData', ensurePrivateDirectory(path.join(expected, 'electron')));
    const browser = ensurePrivateDirectory(path.join(expected, 'browser'));
    app.setPath('sessionData', ensurePrivateDirectory(path.join(browser, 'session')));
    return expected;
}

async function installOwnerSession(uiOrigin, apiOrigin, capability, browserSession) {
    const health = await request(apiOrigin, '/health');
    if (health.status !== 200) throw new Error('The local API is unavailable.');

    const discovery = await request(uiOrigin, '/api/desktop/runtime-config');
    if (discovery.status !== 200) throw new Error('The local UI is unavailable.');
    const endpoints = JSON.parse(discovery.body);
    if (endpoints?.uiOrigin !== uiOrigin || endpoints?.apiOrigin !== apiOrigin) {
        throw new Error('The UI and API endpoint settings do not match.');
    }

    const bootstrap = await request(apiOrigin, '/api/desktop/session/bootstrap', 'POST', {
        Authorization: `Bearer ${capability}`,
    });
    if (bootstrap.status !== 204) throw new Error('The local owner session could not be started.');

    const prefix = `${SESSION_COOKIE}=`;
    const cookies = (bootstrap.headers['set-cookie'] ?? []).filter((value) => value.startsWith(prefix));
    const token = cookies[0]?.split(';', 1)[0].slice(prefix.length);
    if (cookies.length !== 1 || token?.length !== 43 || !TOKEN.test(token)) {
        throw new Error('The local API returned an invalid session cookie.');
    }
    await browserSession.cookies.set({
        url: new URL('/api', apiOrigin).href,
        name: SESSION_COOKIE,
        value: token,
        path: '/api',
        httpOnly: true,
        sameSite: 'strict',
    });
}

function openStudyWindow(uiOrigin, browserSession) {
    browserSession.setPermissionCheckHandler(() => false);
    const window = new BrowserWindow({
        show: false,
        width: 1280,
        height: 850,
        webPreferences: {
            session: browserSession,
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            webSecurity: true,
        },
    });
    browserSession.setPermissionRequestHandler((contents, permission, respond, details) => {
        let requestingUrl;
        try {
            requestingUrl = new URL(details.requestingUrl);
        } catch {
            respond(false);
            return;
        }
        if (contents !== window.webContents || permission !== 'media' || !details.isMainFrame
            || requestingUrl.origin !== uiOrigin || details.mediaTypes?.length !== 1
            || details.mediaTypes[0] !== 'audio') {
            respond(false);
            return;
        }
        const vietnamese = requestingUrl.pathname.startsWith('/vi/');
        void dialog.showMessageBox(window, {
            type: 'question',
            title: 'Dozu',
            message: vietnamese ? 'Cho phép Dozu sử dụng micrô để ghi âm?' : 'Allow Dozu to use the microphone for recording?',
            buttons: vietnamese ? ['Cho phép', 'Từ chối'] : ['Allow', 'Deny'],
            defaultId: 1,
            cancelId: 1,
            noLink: true,
        }).then(({ response }) => {
            respond(response === 0 && !window.isDestroyed() && window.webContents.getURL() === details.requestingUrl);
        }).catch(() => respond(false));
    });
    const restrictNavigation = (event) => {
        if (event.isMainFrame === false) return;
        try {
            if (new URL(event.url).origin === uiOrigin) return;
        } catch {
            // Reject malformed targets.
        }
        event.preventDefault();
    };
    window.webContents.on('will-navigate', restrictNavigation);
    window.webContents.on('will-redirect', restrictNavigation);
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    return window.loadURL(new URL('/en/home', uiOrigin).href).then(() => window.show());
}

async function start() {
    if (process.platform !== 'win32' || process.arch !== 'x64' || process.versions.electron !== ELECTRON_VERSION) {
        throw new Error(`Use Electron ${ELECTRON_VERSION} for Windows x64.`);
    }
    const suppliedCapability = process.env.DOZU_DESKTOP_BOOTSTRAP_TOKEN;
    delete process.env.DOZU_DESKTOP_BOOTSTRAP_TOKEN;
    const dataRoot = configureStorage();
    if (!app.requestSingleInstanceLock()) {
        app.quit();
        return;
    }
    await app.whenReady();
    if (quitting) return;

    let endpoints;
    const stagedRoot = app.isPackaged
        ? await verifyInstalledRuntime(process.resourcesPath, app.getAppPath())
        : process.env.DOZU_MANAGED_RUNTIME_ROOT;
    if (quitting) return;
    if (stagedRoot) {
        const databaseUrl = app.isPackaged ? undefined : process.env.DOZU_DESKTOP_DATABASE_URL;
        delete process.env.DOZU_DESKTOP_DATABASE_URL;
        managedRuntime = startManagedRuntime({
            root: stagedRoot, dataRoot, databaseUrl, safeStorage,
            managePostgres: process.env.DOZU_DESKTOP_MANAGE_POSTGRES === '1' || !databaseUrl,
            onUnexpectedExit: () => {
                dialog.showErrorBox('Do-Zu', 'A local service stopped. Restart Do-Zu to reopen your workspace.');
                app.quit();
            },
        });
        endpoints = await managedRuntime.workspaceReady;
    } else {
        const uiOrigin = loopbackOrigin(process.env.DOZU_DESKTOP_UI_ORIGIN);
        const apiOrigin = loopbackOrigin(process.env.DOZU_DESKTOP_API_ORIGIN);
        if (uiOrigin === apiOrigin) throw new Error('The UI and API require separate loopback ports.');
        if (suppliedCapability?.length !== 43 || !TOKEN.test(suppliedCapability)) {
            throw new Error('The launch capability is missing.');
        }
        endpoints = { uiOrigin, apiOrigin, capability: suppliedCapability };
    }
    if (quitting) return;
    const { uiOrigin, apiOrigin, capability } = endpoints;
    const browserSession = session.defaultSession;
    await installOwnerSession(uiOrigin, apiOrigin, capability, browserSession);
    if (!quitting) await Promise.all([openStudyWindow(uiOrigin, browserSession), managedRuntime?.ready]);
}

app.on('before-quit', (event) => {
    if (shutdownComplete || !managedRuntime) {
        quitting = true;
        return;
    }
    event.preventDefault();
    if (quitting) return;
    quitting = true;
    void managedRuntime.stop().catch(() => {
        dialog.showErrorBox('Do-Zu', 'The local database did not stop cleanly. Check the database process before restarting.');
    }).finally(() => {
        shutdownComplete = true;
        app.quit();
    });
});
app.on('window-all-closed', () => app.quit());
app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
});
void start().catch(async () => {
    if (quitting) return;
    await managedRuntime?.stop().catch(() => {});
    if (quitting) return;
    dialog.showErrorBox('Do-Zu', 'The local workspace could not start. Check the local service setup and restart Do-Zu.');
    app.exit(1);
});
