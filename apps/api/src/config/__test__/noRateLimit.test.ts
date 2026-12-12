import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

/**
 * The Local Service serves one Learner on loopback and is protected by the per-launch token, so it throttles
 * nobody: no express-rate-limit anywhere, and a burst from the Desktop App never gets a 429. Nor does it count the
 * Learner's AI requests against a quota of its own: the Provider they connected sets the limits.
 */
jest.setTimeout(60_000);

// nanoid ships as ESM only, which Jest cannot load; some route modules import it and nothing here calls it.
jest.mock('nanoid', () => ({ nanoid: () => 'id', customAlphabet: () => () => 'id' }));

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

const apiRoot = path.resolve(__dirname, '..', '..', '..');
const sourceFiles = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return sourceFiles(full);
        return /\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name) ? [full] : [];
    });

describe('no rate limiter in front of the Local Service', () => {
    it('express-rate-limit is not a dependency and nothing imports it', () => {
        const manifest = JSON.parse(fs.readFileSync(path.join(apiRoot, 'package.json'), 'utf8'));
        expect({ ...manifest.dependencies, ...manifest.devDependencies }).not.toHaveProperty('express-rate-limit');

        const importers = sourceFiles(path.join(apiRoot, 'src')).filter(file =>
            /express-rate-limit|rate-limit\.config/.test(fs.readFileSync(file, 'utf8'))
        );
        expect(importers).toEqual([]);
        expect(fs.existsSync(path.join(apiRoot, 'src/config/middlewares/rate-limit.config.ts'))).toBe(false);
    });

    it('index.ts registers no rate limiting', () => {
        const index = fs.readFileSync(path.join(apiRoot, 'src/index.ts'), 'utf8');

        expect(index).not.toMatch(/rate-?limit/i);
    });

    it('requests without the launch token are still rejected, every time, with no limiter in front', async () => {
        const { launchTokenGuard, LAUNCH_TOKEN_HEADER } = await import('@/config/desktop.config');
        const app = express();
        app.get('/guarded', launchTokenGuard({ DOZU_LAUNCH_TOKEN: 'secret' }), (_req, res) => {
            res.json({ ok: true });
        });
        const server = http.createServer(app);
        await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
        const { port } = server.address() as AddressInfo;
        const get = (headers: Record<string, string> = {}) =>
            fetch(`http://127.0.0.1:${port}/guarded`, { headers }).then(response => response.status);

        try {
            const burst = async (headers?: Record<string, string>) => {
                const statuses: number[] = [];
                for (let batch = 0; batch < 10; batch += 1) {
                    statuses.push(...(await Promise.all(Array.from({ length: 30 }, () => get(headers)))));
                }
                return statuses;
            };
            const without = await burst();
            const withToken = await burst({ [LAUNCH_TOKEN_HEADER]: 'secret' });

            expect(new Set(without)).toEqual(new Set([401]));
            expect(new Set(withToken)).toEqual(new Set([200]));
        } finally {
            server.closeAllConnections();
            await new Promise(resolve => server.close(resolve));
        }
    });

    it('a burst on the upload routes, which used to allow 10 a minute, is not throttled', async () => {
        const { default: uploadRouter } = await import('@/routes/uploads/upload.routes');
        const { handleError } = await import('@/core/error');
        const app = express();
        app.use(express.json());
        app.use('/upload', uploadRouter);
        app.use(handleError);
        const server = http.createServer(app);
        await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
        const { port } = server.address() as AddressInfo;

        try {
            const statuses: number[] = [];
            for (let batch = 0; batch < 20; batch += 1) {
                const responses = await Promise.all(
                    Array.from({ length: 30 }, () =>
                        fetch(`http://127.0.0.1:${port}/upload/single`, { method: 'POST' })
                    )
                );
                statuses.push(...responses.map(response => response.status));
            }

            expect(statuses).toHaveLength(600);
            expect(statuses).not.toContain(429);
        } finally {
            server.closeAllConnections();
            await new Promise(resolve => server.close(resolve));
        }
    });
});
