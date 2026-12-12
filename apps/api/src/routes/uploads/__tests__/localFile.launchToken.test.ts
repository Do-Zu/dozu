import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

/**
 * Signed local file URLs in the Desktop App: the signature authorizes the file, and the launch token is needed as
 * on every /api route (issue #66). Mounted as index.ts mounts them: parsers, CORS, then the guard.
 */
jest.setTimeout(60_000);

const TOKEN = 'launch-token-for-file-urls';
const PDF = Buffer.from('%PDF-1.7\n\u0000\u0001ÿ binary bytes', 'latin1');

describe('signed local file URLs with the launch token guard on', () => {
    const envBefore = { ...process.env };
    let dataDir: string;
    let server: http.Server;
    let uploadUrl: string;
    let downloadUrl: string;
    const token = { 'x-dozu-launch-token': TOKEN };
    const pdfType = { 'content-type': 'application/pdf' };

    beforeAll(async () => {
        dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-signed-'));
        const app = express();
        server = http.createServer(app);
        await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));

        // What the supervisor gives the Local Service; the config is read when the modules are first loaded.
        Object.assign(process.env, {
            NODE_ENV: 'production',
            DOZU_DESKTOP: '1',
            DOZU_DATA_DIR: dataDir,
            DOZU_LAUNCH_TOKEN: TOKEN,
            ALLOWED_ORIGINS: '',
            HOST: '127.0.0.1',
            PORT: String((server.address() as AddressInfo).port),
        });
        delete process.env.BACKEND_BASE_URL;
        delete process.env.BACK_END_URL;
        jest.resetModules();
        const { parserMiddleware } = await import('@/config/middlewares/parse.config');
        const { default: cors } = await import('@/config/middlewares/cors.config');
        const { launchTokenGuard } = await import('@/config/desktop.config');
        const { default: uploadRoutes } = await import('@/routes/uploads/upload.routes');
        const { handleError } = await import('@/core/error');
        const { localFileStore } = await import('@/services/uploads/files/localFileStore.service');

        app.use(parserMiddleware.json());
        app.use(parserMiddleware.urlencoded());
        app.use(cors());
        app.use('/api', launchTokenGuard(), express.Router().use('/upload', uploadRoutes));
        app.use(handleError);

        const target = localFileStore.createUploadTarget({
            fileName: 'Bài giảng.pdf',
            fileSize: PDF.length,
            fileType: '.pdf',
            contentType: 'application/pdf',
        });
        uploadUrl = target.uploadUrl;
        downloadUrl = localFileStore.createDownloadUrl(target.fileKey).downloadUrl;
    });

    afterAll(async () => {
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
        fs.rmSync(dataDir, { recursive: true, force: true });
        process.env = envBefore;
    });

    it('refuses an upload without the token, although the signature is good, and stores nothing', async () => {
        const response = await fetch(uploadUrl, { method: 'PUT', headers: pdfType, body: PDF });

        expect(response.status).toBe(401);
        expect((await fetch(downloadUrl, { headers: token })).status).toBe(404);
    });

    it('takes an upload that carries the token', async () => {
        const response = await fetch(uploadUrl, { method: 'PUT', headers: { ...pdfType, ...token }, body: PDF });

        expect(response.status).toBe(200);
    });

    it('serves the same bytes back only with the token', async () => {
        expect((await fetch(downloadUrl)).status).toBe(401);

        const response = await fetch(downloadUrl, { headers: token });
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toContain('application/pdf');
        expect(Buffer.from(await response.arrayBuffer()).equals(PDF)).toBe(true);
    });

    it('still needs a good signature from a caller that has the token', async () => {
        const forged = downloadUrl.replace(/sig=.*/, 'sig=00');

        expect((await fetch(forged, { headers: token })).status).toBe(403);
    });

    it.each([
        ['PUT', 'content-type,x-dozu-launch-token'],
        ['GET', 'x-dozu-launch-token'],
    ])('lets the Desktop App UI preflight a %s with those headers', async (method, headers) => {
        const response = await fetch(method === 'PUT' ? uploadUrl : downloadUrl, {
            method: 'OPTIONS',
            headers: { origin: 'app://dozu', 'access-control-request-method': method, 'access-control-request-headers': headers },
        });

        expect(response.status).toBe(204);
        expect(response.headers.get('access-control-allow-origin')).toBe('app://dozu');
        expect(response.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('x-dozu-launch-token');
    });
});
