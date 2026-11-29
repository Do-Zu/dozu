const { app, BrowserWindow, dialog, session } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const ELECTRON_VERSION = '45.2.3';
const SESSION_COOKIE = 'dozu_desktop_session';
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

function loopbackOrigin(value) {
    const port = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(value ?? '')?.[1];
    if (!port || Number(port) > 65535 || port === '80' || value !== `http://127.0.0.1:${port}`) {
        throw new Error('Local service origins must use 127.0.0.1 and explicit ports.');
    }
    return value;
}

function configureStorage() {
    const { LOCALAPPDATA, DOZU_DATA_DIR } = process.env;
    if (!LOCALAPPDATA || !DOZU_DATA_DIR || !/^[a-z]:\\/i.test(LOCALAPPDATA)
        || !/^[a-z]:\\/i.test(DOZU_DATA_DIR) || DOZU_DATA_DIR.split(/[\\/]/).includes('..')) {
        throw new Error('The host requires a provisioned Local AppData directory.');
    }
    const expected = path.resolve(LOCALAPPDATA, 'Do-Zu', 'Dozu');
    if (path.relative(expected, DOZU_DATA_DIR) !== '' || path.relative(expected, fs.realpathSync.native(expected)) !== '') {
        throw new Error('The provisioned desktop data directory does not match Local AppData.');
    }

    const childDirectory = (parent, name) => {
        const target = path.join(parent, name);
        if (!fs.existsSync(target)) fs.mkdirSync(target);
        const stats = fs.lstatSync(target);
        if (!stats.isDirectory() || stats.isSymbolicLink() || path.relative(target, fs.realpathSync.native(target)) !== '') {
            throw new Error('The desktop storage directory contains a redirected path.');
        }
        return target;
    };

    app.setPath('userData', childDirectory(expected, 'electron'));
    app.setPath('sessionData', childDirectory(childDirectory(expected, 'browser'), 'session'));
}

function request(origin, route, method = 'GET', headers = {}) {
    return new Promise((resolve, reject) => {
        const req = http.request(new URL(route, origin), { method, headers, agent: false }, (response) => {
            let body = '';
            response.setEncoding('utf8');
            response.on('data', (chunk) => {
                body += chunk;
                if (body.length > 8192) req.destroy(new Error('Local service response is too large.'));
            });
            response.on('error', reject);
            response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body }));
        });
        const timer = setTimeout(() => req.destroy(new Error('Local service request timed out.')), 5000);
        req.on('close', () => clearTimeout(timer));
        req.on('error', reject);
        req.end();
    });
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
    browserSession.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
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
    const uiOrigin = loopbackOrigin(process.env.DOZU_DESKTOP_UI_ORIGIN);
    const apiOrigin = loopbackOrigin(process.env.DOZU_DESKTOP_API_ORIGIN);
    if (uiOrigin === apiOrigin) throw new Error('The UI and API require separate loopback ports.');
    const capability = process.env.DOZU_DESKTOP_BOOTSTRAP_TOKEN;
    delete process.env.DOZU_DESKTOP_BOOTSTRAP_TOKEN;
    if (capability?.length !== 43 || !TOKEN.test(capability)) throw new Error('The launch capability is missing.');
    configureStorage();
    if (!app.requestSingleInstanceLock()) {
        app.quit();
        return;
    }
    await app.whenReady();
    const browserSession = session.defaultSession;
    await installOwnerSession(uiOrigin, apiOrigin, capability, browserSession);
    await openStudyWindow(uiOrigin, browserSession);
}

app.on('window-all-closed', () => app.quit());
app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
});
void start().catch(() => {
    dialog.showErrorBox('Do-Zu', 'The local workspace could not start. Check the local service setup and restart Do-Zu.');
    app.exit(1);
});
