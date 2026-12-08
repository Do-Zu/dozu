import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { SidecarSupervisor } from '../src/supervisor/sidecar-supervisor';
import { LaunchContext, SidecarProcess, SidecarSpec } from '../src/supervisor/types';

// The Local Service owns the database: on quit it needs time to take its exit backup and release the
// data folder lock, so the supervisor asks it to stop and only kills it if it does not leave in time.
class Proc implements SidecarProcess {
    private ee = new EventEmitter();
    events: string[] = [];
    constructor(readonly ctx: LaunchContext, private readonly behaviour: 'exits-when-asked' | 'ignores-request' | 'no-request-support') {
        if (behaviour !== 'no-request-support') this.requestStop = () => {
            this.events.push('requestStop');
            if (this.behaviour === 'exits-when-asked') setTimeout(() => this.ee.emit('exit', 0), 20);
        };
    }
    requestStop?: () => void;
    onExit(l: (c: number | null) => void) { this.ee.once('exit', l); }
    kill() { this.events.push('kill'); queueMicrotask(() => this.ee.emit('exit', null)); }
}

const start = async (behaviour: ConstructorParameters<typeof Proc>[1], gracefulStopMs: number, ready = true) => {
    let proc!: Proc;
    const spec: SidecarSpec = { name: 'fake', readinessPath: '/health', tokenHeader: 'x', launch: (ctx) => (proc = new Proc(ctx, behaviour)) };
    const sup = new SidecarSupervisor(spec, { gracefulStopMs, stopTimeoutMs: 50, probeIntervalMs: 1, readyTimeoutMs: 200 }, {
        findFreePort: async () => 4000, createToken: () => 't', sleep: (ms) => new Promise((r) => setTimeout(r, ms)), probe: async () => ready,
    });
    if (ready) await sup.start();
    return { sup, get proc() { return proc; } };
};

describe('stopping the sidecar', () => {
    it('asks it to stop first and does not kill a process that leaves on its own', async () => {
        const { sup, proc } = await start('exits-when-asked', 500);
        await sup.stop();
        expect(proc.events).toEqual(['requestStop']);
        expect(sup.info().state).toBe('stopped');
    });

    it('kills it when it ignores the request for longer than gracefulStopMs', async () => {
        const { sup, proc } = await start('ignores-request', 60);
        const t0 = Date.now();
        await sup.stop();
        expect(proc.events).toEqual(['requestStop', 'kill']);
        expect(Date.now() - t0).toBeGreaterThanOrEqual(55);
    });

    it('kills straight away a process that cannot be asked', async () => {
        const { sup, proc } = await start('no-request-support', 500);
        await sup.stop();
        expect(proc.events).toEqual(['kill']);
    });

    it('does not hard-kill a service that is still starting when the Learner quits: stop() owns the graceful wait', async () => {
        const h = await start('exits-when-asked', 500, false);
        const { sup } = h;
        const starting = sup.start().catch((e) => e);
        await new Promise((r) => setTimeout(r, 30));

        await sup.stop();
        const outcome = await starting;

        expect(outcome).toMatchObject({ name: 'SidecarStoppedError' });
        expect(h.proc.events).toEqual(['requestStop']); // it was left to exit by itself, never killed
    });
});
