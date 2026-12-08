import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { SidecarSupervisor } from '../src/supervisor/sidecar-supervisor';
import { SidecarProcess, SidecarSpec, SidecarStartError, SidecarStoppedError, LaunchContext } from '../src/supervisor/types';

/** A fake process the test can crash or make ready. */
class FakeProc implements SidecarProcess {
    private ee = new EventEmitter();
    killed = false;
    constructor(public ctx: LaunchContext) {}
    onExit(l: (c: number | null) => void) { this.ee.once('exit', l); }
    kill() { if (!this.killed) { this.killed = true; queueMicrotask(() => this.ee.emit('exit', null)); } }
    crash(code = 1) { this.ee.emit('exit', code); }
}

function harness(opts: { readyOnAttempt?: (n: number) => boolean } = {}) {
    const procs: FakeProc[] = [];
    const ready = new Set<FakeProc>();
    const spec: SidecarSpec = {
        name: 'fake',
        readinessPath: '/health',
        tokenHeader: 'x-token',
        launch: (ctx) => {
            const p = new FakeProc(ctx);
            procs.push(p);
            if (opts.readyOnAttempt?.(ctx.attempt) ?? true) ready.add(p);
            return p;
        },
    };
    const probes: { url: string; token: string }[] = [];
    const sup = new SidecarSupervisor(
        spec,
        { backoffMs: [1], probeIntervalMs: 1, readyTimeoutMs: 80, stopTimeoutMs: 50, maxRestarts: 2, maxStartAttempts: 2, stableAfterMs: 60_000 },
        {
            findFreePort: async () => 4321,
            createToken: () => 'tok',
            sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 5))),
            probe: async (url, _h, token) => {
                probes.push({ url, token });
                const last = procs[procs.length - 1];
                return !!last && ready.has(last) && !last.killed;
            },
        },
    );
    const states: string[] = [];
    sup.on('state', (i) => states.push(i.state));
    return { sup, procs, states, probes };
}
const until = async (cond: () => boolean) => { for (let i = 0; i < 400 && !cond(); i++) await new Promise((r) => setTimeout(r, 5)); };

describe('sidecar supervisor', () => {
    it('assigns a port and token, probes with the token, and reports ready', async () => {
        const h = harness();
        const info = await h.sup.start();
        expect(info).toMatchObject({ state: 'ready', port: 4321, baseUrl: 'http://127.0.0.1:4321' });
        expect(h.procs[0].ctx).toEqual({ port: 4321, token: 'tok', attempt: 1 });
        expect(h.probes[0]).toEqual({ url: 'http://127.0.0.1:4321/health', token: 'tok' });
        expect(h.sup.launchToken).toBe('tok');
        await h.sup.stop();
    });

    it('retries a start that exits early, then succeeds', async () => {
        const h = harness({ readyOnAttempt: (n) => n >= 2 });
        const p = h.sup.start();
        await until(() => h.procs.length === 1);
        h.procs[0].crash(7);
        const info = await p;
        expect(info.state).toBe('ready');
        expect(h.procs).toHaveLength(2);
        await h.sup.stop();
    });

    it('treats stop() during start as stopped, not failed', async () => {
        const h = harness({ readyOnAttempt: () => false });
        const p = h.sup.start();
        const settled = p.then(() => 'ok', (e) => e);
        await until(() => h.procs.length === 1);
        await h.sup.stop();
        expect(await settled).toBeInstanceOf(SidecarStoppedError);
        expect(h.sup.info().state).toBe('stopped');
        expect(h.procs).toHaveLength(1);
    });

    it('does not wait forever for a process that ignores kill()', async () => {
        const spec: SidecarSpec = {
            name: 'stuck', readinessPath: '/health', tokenHeader: 'x-token',
            launch: () => ({ onExit: () => {}, kill: () => {} }), // never exits
        };
        const sup = new SidecarSupervisor(spec, { maxStartAttempts: 2, readyTimeoutMs: 20, probeIntervalMs: 1, stopTimeoutMs: 20, backoffMs: [1] }, {
            findFreePort: async () => 1, createToken: () => 't', probe: async () => false,
            sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 20))),
        });
        await expect(sup.start()).rejects.toBeInstanceOf(SidecarStartError);
        expect(sup.info().state).toBe('failed');
    });

    it('rejects with SidecarStartError and state failed when it never becomes ready', async () => {
        const h = harness({ readyOnAttempt: () => false });
        await expect(h.sup.start()).rejects.toBeInstanceOf(SidecarStartError);
        expect(h.sup.info().state).toBe('failed');
        expect(h.sup.info().lastError).toMatch(/not ready after/);
        expect(h.procs).toHaveLength(2);
        expect(h.procs.every((p) => p.killed)).toBe(true);
    });

    it('restarts after a crash on the same port and token', async () => {
        const h = harness();
        await h.sup.start();
        h.procs[0].crash(1);
        await until(() => h.procs.length === 2 && h.sup.info().state === 'ready');
        expect(h.sup.info()).toMatchObject({ state: 'ready', restarts: 1, port: 4321 });
        expect(h.procs[1].ctx).toMatchObject({ port: 4321, token: 'tok', attempt: 2 });
        expect(h.states).toContain('restarting');
        await h.sup.stop();
    });

    it('gives up after maxRestarts crashes in a row and ends in failed', async () => {
        const h = harness();
        await h.sup.start();
        for (let i = 0; i < 3; i++) {
            await until(() => h.procs.length === i + 1 && h.sup.info().state === 'ready');
            h.procs[i].crash(1);
        }
        await until(() => h.sup.info().state === 'failed');
        expect(h.sup.info().state).toBe('failed');
        expect(h.sup.info().lastError).toMatch(/gave up after 2 restarts/);
        expect(h.procs).toHaveLength(3);
    });

    it('stops the process on stop() and does not restart it', async () => {
        const h = harness();
        await h.sup.start();
        await h.sup.stop();
        expect(h.procs[0].killed).toBe(true);
        expect(h.sup.info().state).toBe('stopped');
        await new Promise((r) => setTimeout(r, 30));
        expect(h.procs).toHaveLength(1);
    });
});
