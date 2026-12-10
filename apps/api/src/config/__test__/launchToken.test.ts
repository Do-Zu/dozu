import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

/**
 * The Local Service is protected by a per-launch secret: every /api request (plain, streaming/SSE, uploads) needs it,
 * CORS admits only the Desktop App origin, and the secret never reaches a log or a response.
 */
jest.setTimeout(60_000);

const TOKEN = 'launch-token-0123456789abcdef-must-never-leak';
const APP_ORIGIN = 'app://dozu';

const logged: string[] = [];
jest.mock('@/utils/logger', () => {
    const record = (...args: unknown[]) => logged.push(args.map(a => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
    return {
        __esModule: true,
        default: { info: record, error: record, warn: record, debug: record, http: record },
    };
});

const startApp = async () => {
    // Environment the Desktop App's supervisor gives the Local Service. cors.config reads it when first loaded.
    process.env.DOZU_DESKTOP = '1';
    process.env.DOZU_LAUNCH_TOKEN = TOKEN;
    process.env.ALLOWED_ORIGINS = '';
    process.env.NODE_ENV = 'production';
    jest.resetModules();
    const { default: cors } = await import('@/config/middlewares/cors.config');
    const { default: morganConfig } = await import('@/config/middlewares/morgan.config');
    const { launchTokenGuard } = await import('@/config/desktop.config');
    const { handleError } = await import('@/core/error');

    const router = express.Router();
    router.get('/learner', (_req, res) => void res.json({ ok: true }));
    router.post('/content/upload', express.json(), (_req, res) => void res.json({ uploaded: true }));
    router.get('/stream', (_req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
        res.write('data: {"status":"completed"}\n\n');
        res.end();
    });

    const app = express();
    app.use(cors());
    app.use(morganConfig);
    app.get('/health', launchTokenGuard(), (_req, res) => void res.json({ ok: true }));
    app.use('/api', launchTokenGuard(), router);
    app.use(handleError);

    const server = http.createServer(app);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    return {
        base: `http://127.0.0.1:${port}`,
        stop: async () => {
            server.closeAllConnections();
            await new Promise(resolve => server.close(resolve));
        },
    };
};

describe('the per-launch token on the Local Service', () => {
    let service: Awaited<ReturnType<typeof startApp>>;
    const header = { 'x-dozu-launch-token': TOKEN };

    beforeAll(async () => {
        service = await startApp();
    });
    afterAll(async () => {
        await service.stop();
        delete process.env.DOZU_DESKTOP;
        delete process.env.DOZU_LAUNCH_TOKEN;
        delete process.env.ALLOWED_ORIGINS;
    });

    it.each([
        ['GET', '/api/learner'],
        ['POST', '/api/content/upload'],
        ['GET', '/api/stream'],
        ['GET', '/api/does-not-exist'],
        ['GET', '/health'],
    ])('%s %s is rejected without the token', async (method, url) => {
        const response = await fetch(service.base + url, { method, headers: { 'content-type': 'application/json' }, body: method === 'POST' ? '{}' : undefined });
        expect(response.status).toBe(401);
        expect(JSON.stringify(await response.json())).not.toContain(TOKEN);
    });

    it('rejects a wrong, empty or near-miss token', async () => {
        for (const bad of ['wrong', '', TOKEN.slice(0, -1), `${TOKEN}x`, TOKEN.toUpperCase()]) {
            const response = await fetch(`${service.base}/api/learner`, { headers: { 'x-dozu-launch-token': bad } });
            expect(response.status).toBe(401);
        }
    });

    it('does not take the token from the query string or a cookie', async () => {
        expect((await fetch(`${service.base}/api/learner?token=${TOKEN}`)).status).toBe(401);
        expect((await fetch(`${service.base}/api/learner`, { headers: { cookie: `x-dozu-launch-token=${TOKEN}` } })).status).toBe(401);
    });

    it('serves API, upload, SSE and health requests that carry the token', async () => {
        expect((await fetch(`${service.base}/api/learner`, { headers: header })).status).toBe(200);
        expect((await fetch(`${service.base}/api/content/upload`, { method: 'POST', headers: { ...header, 'content-type': 'application/json' }, body: '{}' })).status).toBe(200);
        expect((await fetch(`${service.base}/health`, { headers: header })).status).toBe(200);
        const stream = await fetch(`${service.base}/api/stream`, { headers: header });
        expect(stream.status).toBe(200);
        expect(await stream.text()).toContain('completed');
    });

    it('CORS admits the Desktop App origin and no other, never a wildcard', async () => {
        const preflight = (origin: string) =>
            fetch(`${service.base}/api/learner`, {
                method: 'OPTIONS',
                headers: { origin, 'access-control-request-method': 'GET', 'access-control-request-headers': 'x-dozu-launch-token' },
            });

        const app = await preflight(APP_ORIGIN);
        expect(app.headers.get('access-control-allow-origin')).toBe(APP_ORIGIN);
        expect(app.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('x-dozu-launch-token');

        for (const origin of ['https://evil.example', 'http://localhost:3000', 'http://127.0.0.1:3000', 'app://dozu.evil.example', 'null']) {
            const other = await preflight(origin);
            expect(other.headers.get('access-control-allow-origin')).toBeNull();
        }

        const actual = await fetch(`${service.base}/api/learner`, { headers: { ...header, origin: 'https://evil.example' } });
        expect(actual.headers.get('access-control-allow-origin')).toBeNull();
        expect(actual.headers.get('access-control-allow-origin')).not.toBe('*');
    });

    it('never writes the token to a log or echoes it in a response', async () => {
        // (the query-string probe above logs its URL, which is why the token is never accepted there)
        logged.length = 0;
        await fetch(`${service.base}/api/learner`, { headers: header });
        await fetch(`${service.base}/api/learner`, { headers: { 'x-dozu-launch-token': `${TOKEN}-wrong` } });
        await fetch(`${service.base}/api/nope`);
        expect(logged.length).toBeGreaterThan(0); // the request log is active, and it has no token in it
        expect(logged.join('\n')).not.toContain(TOKEN);
        const ok = await fetch(`${service.base}/api/learner`, { headers: header });
        expect([...ok.headers.values()].join('\n')).not.toContain(TOKEN);
    });
});

describe('Local Service wiring', () => {
    const apiRoot = path.resolve(__dirname, '..', '..', '..');
    const index = fs.readFileSync(path.join(apiRoot, 'src/index.ts'), 'utf8');

    it('mounts the token guard in front of every /api route', () => {
        expect(index).toMatch(/app\.use\('\/api',\s*launchTokenGuard\(\),\s*router\)/);
    });

    it('binds to loopback in the Desktop App', () => {
        expect(index).toMatch(/server\.listen\(port,\s*bindHost,/);
    });
});
