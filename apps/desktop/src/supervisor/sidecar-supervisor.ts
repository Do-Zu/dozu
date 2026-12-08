import { EventEmitter } from 'node:events';
import { defaultDeps, LOOPBACK } from './defaults';
import {
    DEFAULT_SUPERVISOR_OPTIONS,
    SidecarInfo,
    SidecarProcess,
    SidecarSpec,
    SidecarStartError,
    SidecarStoppedError,
    SidecarState,
    SupervisorDeps,
    SupervisorOptions,
} from './types';

/**
 * Runs one sidecar: assigns a loopback port and a launch token, starts it, waits until the
 * readiness probe passes, restarts it after a crash, stops it on quit.
 *
 * Port and token are assigned once and reused on every restart, so addresses already handed
 * to the UI stay valid. Events: 'state' (SidecarInfo) on every change.
 */
export class SidecarSupervisor extends EventEmitter {
    private readonly opts: SupervisorOptions;
    private readonly deps: SupervisorDeps;
    private state: SidecarState = 'idle';
    private port = 0;
    private token = '';
    private proc: SidecarProcess | null = null;
    private exited: Promise<void> = Promise.resolve();
    private attempt = 0;
    private restarts = 0;
    private recentRestarts = 0;
    private readyAt = 0;
    private lastError: string | undefined;
    private stopping = false;
    private startPromise: Promise<SidecarInfo> | null = null;

    constructor(
        private readonly spec: SidecarSpec,
        options: Partial<SupervisorOptions> = {},
        deps: Partial<SupervisorDeps> = {},
    ) {
        super();
        this.opts = { ...DEFAULT_SUPERVISOR_OPTIONS, ...options };
        this.deps = { ...defaultDeps, ...deps };
    }

    info(): SidecarInfo {
        return {
            name: this.spec.name,
            state: this.state,
            port: this.port,
            baseUrl: this.port ? `http://${LOOPBACK}:${this.port}` : '',
            restarts: this.restarts,
            lastError: this.lastError,
        };
    }

    /** Process id of the running sidecar, if the launcher reports one. */
    get pid(): number | undefined {
        return this.proc?.pid;
    }

    /** The launch token the sidecar was given. Valid after start() has begun. */
    get launchToken(): string {
        return this.token;
    }

    /** Resolves when the sidecar is ready; rejects with SidecarStartError once retries run out. */
    start(): Promise<SidecarInfo> {
        if (!this.startPromise) this.startPromise = this.firstStart();
        return this.startPromise;
    }

    async stop(): Promise<void> {
        this.stopping = true;
        const proc = this.proc;
        if (proc) {
            let left = false;
            if (proc.requestStop) {
                proc.requestStop();
                left = await Promise.race([this.exited.then(() => true), this.deps.sleep(this.opts.gracefulStopMs).then(() => false)]);
                if (!left) this.log(`did not stop within ${this.opts.gracefulStopMs} ms of being asked; killing it`);
            }
            if (!left) {
                proc.kill();
                await this.waitForExit();
            }
        }
        this.proc = null;
        this.setState('stopped');
    }

    private log(msg: string) {
        this.opts.log?.(`[${this.spec.name}] ${msg}`);
    }

    private setState(state: SidecarState, error?: string) {
        this.state = state;
        if (error !== undefined) this.lastError = error;
        this.emit('state', this.info());
    }

    private async firstStart(): Promise<SidecarInfo> {
        this.port = await this.deps.findFreePort();
        this.token = this.deps.createToken();
        this.setState('starting');
        let failure = 'did not start';
        for (let i = 1; i <= this.opts.maxStartAttempts; i++) {
            if (this.stopping) throw new SidecarStoppedError(this.spec.name);
            const result = await this.launchAndWait();
            if (result === 'ready') {
                this.watchForCrash();
                return this.info();
            }
            failure = result;
            this.log(`start attempt ${i}/${this.opts.maxStartAttempts} failed: ${failure}`);
            // stop() owns the shutdown of a quit: it asked the process to leave and waits for it, so do not kill it here
            if (this.stopping) throw new SidecarStoppedError(this.spec.name);
            this.proc?.kill();
            await this.waitForExit();
            // a quit during start is not a failure: keep the 'stopped' state and skip the retry wait
            if (this.stopping) throw new SidecarStoppedError(this.spec.name);
            if (i < this.opts.maxStartAttempts) await this.deps.sleep(this.backoff(i));
        }
        this.setState('failed', failure);
        throw new SidecarStartError(this.spec.name, failure);
    }

    /** Waits for the process to end, but not forever: a hung process must not block start or restart. */
    private waitForExit(): Promise<unknown> {
        return Promise.race([this.exited, this.deps.sleep(this.opts.stopTimeoutMs)]);
    }

    private backoff(n: number): number {
        const b = this.opts.backoffMs;
        return b[Math.min(n, b.length) - 1] ?? 0;
    }

    /** Starts the process and waits for readiness. Returns 'ready' or a failure description. */
    private async launchAndWait(): Promise<'ready' | string> {
        this.attempt++;
        let exitCode: number | null | undefined;
        let resolveExit!: () => void;
        this.exited = new Promise<void>((r) => (resolveExit = r));
        let proc: SidecarProcess;
        try {
            proc = this.spec.launch({ port: this.port, token: this.token, attempt: this.attempt });
        } catch (e) {
            resolveExit();
            return `could not launch: ${(e as Error).message}`;
        }
        this.proc = proc;
        proc.onExit((code) => {
            exitCode = code;
            resolveExit();
            this.onProcessExit(proc, code);
        });

        const url = `http://${LOOPBACK}:${this.port}${this.spec.readinessPath}`;
        const deadline = Date.now() + this.opts.readyTimeoutMs;
        while (Date.now() < deadline) {
            if (exitCode !== undefined) return `exited with code ${exitCode} before it was ready`;
            if (this.stopping) return 'stopped while starting';
            if (await this.deps.probe(url, this.spec.tokenHeader, this.token)) {
                if (exitCode !== undefined) return `exited with code ${exitCode} before it was ready`;
                this.readyAt = Date.now();
                this.setState('ready');
                return 'ready';
            }
            await this.deps.sleep(this.opts.probeIntervalMs);
        }
        return `not ready after ${this.opts.readyTimeoutMs} ms`;
    }

    private crashListener: ((code: number | null) => void) | null = null;

    private watchForCrash() {
        this.crashListener = (code) => void this.recover(code);
    }

    private onProcessExit(proc: SidecarProcess, code: number | null) {
        if (proc !== this.proc || this.stopping) return;
        this.crashListener?.(code);
    }

    private async recover(code: number | null) {
        this.crashListener = null;
        if (Date.now() - this.readyAt >= this.opts.stableAfterMs) this.recentRestarts = 0;
        const reason = `exited with code ${code}`;
        while (!this.stopping) {
            if (this.recentRestarts >= this.opts.maxRestarts) {
                this.log(`giving up after ${this.recentRestarts} restarts`);
                this.setState('failed', `${reason}; gave up after ${this.recentRestarts} restarts`);
                return;
            }
            this.recentRestarts++;
            this.restarts++;
            this.setState('restarting', reason);
            this.log(`${reason}; restart ${this.recentRestarts}/${this.opts.maxRestarts}`);
            await this.deps.sleep(this.backoff(this.recentRestarts));
            if (this.stopping) return;
            const result = await this.launchAndWait();
            if (result === 'ready') {
                this.watchForCrash();
                return;
            }
            this.log(`restart failed: ${result}`);
            this.lastError = result;
            if (this.stopping) return;
            this.proc?.kill();
            await this.waitForExit();
        }
    }
}
