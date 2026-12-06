import { describe, expect, it } from 'vitest';
import http from 'node:http';
import path from 'node:path';
import { SidecarSupervisor } from '../src/supervisor/sidecar-supervisor';
import { childProcessLauncher } from '../src/supervisor/launchers';

// Real processes, real ports, real HTTP probes: the supervisor drives a Node fixture through the
// same launcher shape a Rust or Go binary would use.
const fixture = path.join(__dirname, 'fixtures', 'sidecar.cjs');
const spec = (crashAfterMs = 0) => ({
    name: 'fixture',
    readinessPath: '/health',
    tokenHeader: 'x-dozu-launch-token',
    launch: childProcessLauncher(process.execPath, [fixture], (ctx) => ({
        env: { ...process.env, PORT: String(ctx.port), DOZU_LAUNCH_TOKEN: ctx.token, FIXTURE_CRASH_AFTER_MS: String(ctx.attempt === 1 ? crashAfterMs : 0) } as Record<string, string>,
    })),
});
const get = (url: string, token?: string) =>
    new Promise<number>((resolve) => http.get(url, { headers: token ? { 'x-dozu-launch-token': token } : {} }, (r) => { r.resume(); resolve(r.statusCode ?? 0); }).on('error', () => resolve(0)));
const until = async (c: () => boolean, ms = 8000) => { const t = Date.now(); while (!c() && Date.now() - t < ms) await new Promise((r) => setTimeout(r, 25)); };

describe('supervisor with a real process', () => {
    it('starts, passes the token, restarts after a crash, and stops on quit', async () => {
        const sup = new SidecarSupervisor(spec(600), { backoffMs: [50], probeIntervalMs: 50 });
        const info = await sup.start();
        expect(info.state).toBe('ready');
        expect(await get(`${info.baseUrl}/health`)).toBe(401); // no token: refused
        expect(await get(`${info.baseUrl}/health`, sup.launchToken)).toBe(200);

        await until(() => sup.info().restarts === 1 && sup.info().state === 'ready'); // attempt 1 crashes at 600 ms
        expect(sup.info()).toMatchObject({ restarts: 1, state: 'ready', port: info.port });
        expect(await get(`${info.baseUrl}/health`, sup.launchToken)).toBe(200);

        await sup.stop();
        expect(sup.info().state).toBe('stopped');
        expect(await get(`${info.baseUrl}/health`, sup.launchToken)).toBe(0); // port is closed
    });

    it('reports a failed start for a command that does not exist', async () => {
        const bad = { ...spec(), launch: childProcessLauncher('definitely-not-a-real-binary', [], () => ({ env: {} })) };
        const sup = new SidecarSupervisor(bad, { backoffMs: [10], maxStartAttempts: 2, readyTimeoutMs: 1000, probeIntervalMs: 20 });
        await expect(sup.start()).rejects.toThrow(/exited with code null/);
        expect(sup.info().state).toBe('failed');
    });
});
